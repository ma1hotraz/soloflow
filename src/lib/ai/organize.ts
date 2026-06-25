import OpenAI from "openai";
import { aiOutputSchema, type AiOutput } from "@/lib/schemas";
import type { AiOutcome, UserTaskPreference } from "@/lib/types";
import { AI_JSON_SCHEMA, SYSTEM_PROMPT, buildUserPrompt } from "./prompt";

const TIMEOUT_MS = Math.min(
  Math.max(Number(process.env.AI_TIMEOUT_MS || 2500), 500),
  3000,
);

export interface OrganizeResult {
  output: AiOutput | null;
  outcome: AiOutcome;
  latencyMs: number;
  model: string;
  errorCode: string | null;
}

type Provider = "deepseek" | "openai";

interface ClientInfo {
  client: OpenAI;
  provider: Provider;
  model: string;
}

let deepSeekClient: OpenAI | null = null;
let openAiClient: OpenAI | null = null;

function getClient(): ClientInfo | null {
  const deepSeekKey = process.env.DEEPSEEK_API_KEY?.trim();
  const openAiKey = process.env.OPENAI_API_KEY?.trim();

  // Prefer DeepSeek when both providers are configured.
  if (deepSeekKey) {
    if (!deepSeekClient) {
      deepSeekClient = new OpenAI({
        apiKey: deepSeekKey,
        baseURL:
          process.env.DEEPSEEK_BASE_URL?.trim() ||
          "https://api.deepseek.com",
      });
    }

    return {
      client: deepSeekClient,
      provider: "deepseek",
      model:
        process.env.DEEPSEEK_MODEL?.trim() ||
        "deepseek-v4-flash",
    };
  }

  if (openAiKey) {
    if (!openAiClient) {
      openAiClient = new OpenAI({
        apiKey: openAiKey,
      });
    }

    return {
      client: openAiClient,
      provider: "openai",
      model:
        process.env.OPENAI_MODEL?.trim() ||
        "gpt-4o-mini",
    };
  }

  return null;
}

function extractJsonText(content: string): string | null {
  let text = content.trim();

  // Be defensive if a provider ignores the no-code-fence instruction.
  if (text.startsWith("```")) {
    text = text
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }

  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");

  if (firstBrace === -1 || lastBrace < firstBrace) {
    return null;
  }

  return text.slice(firstBrace, lastBrace + 1);
}

function validateOutput(
  raw: string,
  categories: { id: string; name: string }[],
): AiOutput | null {
  const jsonText = extractJsonText(raw);
  if (!jsonText) {
    return null;
  }

  let json: unknown;
  try {
    json = JSON.parse(jsonText);
  } catch {
    return null;
  }

  const parsed = aiOutputSchema.safeParse(json);
  if (!parsed.success) {
    console.error("AI output schema validation failed", {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        code: issue.code,
        message: issue.message,
      })),
    });
    return null;
  }

  const allowedCategoryIds = new Set(
    categories.map((category) => category.id),
  );

  const data: AiOutput = { ...parsed.data };

  if (
    data.category_id &&
    !allowedCategoryIds.has(data.category_id)
  ) {
    data.category_id = null;
  }

  if (
    data.due_at &&
    Number.isNaN(Date.parse(data.due_at))
  ) {
    data.due_at = null;
  }

  data.starter_minutes = 5;
  data.first_action =
    data.first_action?.trim() || null;

  return data;
}

function errorDetails(error: unknown): {
  name: string;
  message: string;
  status: string | null;
  code: string | null;
} {
  const name =
    error instanceof Error
      ? error.name
      : "UnknownError";

  const message =
    error instanceof Error
      ? error.message
      : String(error);

  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error
      ? String(
          (error as { status?: unknown }).status,
        )
      : null;

  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error
      ? String(
          (error as { code?: unknown }).code,
        )
      : null;

  return { name, message, status, code };
}

/**
 * Calls DeepSeek or OpenAI through the OpenAI-compatible Chat Completions API.
 *
 * This function never throws. Missing credentials, provider errors, timeouts,
 * malformed JSON, and schema-validation failures all return a safe fallback
 * result so the task that was already persisted remains usable.
 */
export async function organizeTask(params: {
  rawInput: string;
  timezone: string;
  categories: { id: string; name: string }[];
  preferences?: UserTaskPreference[];
}): Promise<OrganizeResult> {
  const started = Date.now();
  const clientInfo = getClient();

  if (!clientInfo) {
    return {
      output: null,
      outcome: "fallback",
      latencyMs: 0,
      model:
        process.env.DEEPSEEK_MODEL?.trim() ||
        process.env.OPENAI_MODEL?.trim() ||
        "deepseek-v4-flash",
      errorCode: "no_api_key",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    TIMEOUT_MS,
  );

  try {
    const response =
      await clientInfo.client.chat.completions.create(
        {
          model: clientInfo.model,
          messages: [
            {
              role: "system",
              content: SYSTEM_PROMPT,
            },
            {
              role: "user",
              content: buildUserPrompt({
                rawInput: params.rawInput,
                timezone: params.timezone,
                nowIso: new Date().toISOString(),
                categories: params.categories,
                preferences: params.preferences,
              }),
            },
          ],
          response_format:
            clientInfo.provider === "deepseek"
              ? { type: "json_object" }
              : {
                  type: "json_schema",
                  json_schema: {
                    name: "task_organization",
                    strict: true,
                    schema:
                      AI_JSON_SCHEMA as unknown as Record<
                        string,
                        unknown
                      >,
                  },
                },
          temperature: 0.1,
          max_tokens: 1200,
          stream: false,
        },
        {
          signal: controller.signal,
        },
      );

    const content =
      response.choices[0]?.message?.content;

    if (!content) {
      return {
        output: null,
        outcome: "error",
        latencyMs: Date.now() - started,
        model: clientInfo.model,
        errorCode: "empty_response",
      };
    }

    const output = validateOutput(
      content,
      params.categories,
    );

    if (!output) {
      return {
        output: null,
        outcome: "error",
        latencyMs: Date.now() - started,
        model: clientInfo.model,
        errorCode: "schema_validation_failed",
      };
    }

    return {
      output,
      outcome: "success",
      latencyMs: Date.now() - started,
      model: clientInfo.model,
      errorCode: null,
    };
  } catch (error) {
    const details = errorDetails(error);

    const aborted =
      controller.signal.aborted ||
      details.name === "AbortError" ||
      /abort|timeout/i.test(details.message);

    console.error(
      `${clientInfo.provider} organization request failed`,
      {
        model: clientInfo.model,
        status: details.status,
        code: details.code,
        name: details.name,
        message: details.message,
      },
    );

    const providerCode =
      details.status || details.code;

    return {
      output: null,
      outcome: aborted ? "timeout" : "error",
      latencyMs: Date.now() - started,
      model: clientInfo.model,
      errorCode: aborted
        ? "timeout"
        : providerCode
          ? `${clientInfo.provider}_${providerCode}`
          : "request_failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

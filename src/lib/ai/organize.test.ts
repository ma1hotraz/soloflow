import { afterEach, describe, expect, it, vi } from "vitest";

const originalOpenAiKey = process.env.OPENAI_API_KEY;
const originalDeepseekKey = process.env.DEEPSEEK_API_KEY;
const originalTimeout = process.env.AI_TIMEOUT_MS;

afterEach(() => {
  if (originalOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalOpenAiKey;
  if (originalDeepseekKey === undefined) delete process.env.DEEPSEEK_API_KEY;
  else process.env.DEEPSEEK_API_KEY = originalDeepseekKey;
  if (originalTimeout === undefined) delete process.env.AI_TIMEOUT_MS;
  else process.env.AI_TIMEOUT_MS = originalTimeout;
  vi.doUnmock("openai");
  vi.resetModules();
});

describe("organizeTask reliability", () => {
  it("never throws and returns an immediate fallback when no OpenAI or DeepSeek key exists", async () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.DEEPSEEK_API_KEY;
    vi.resetModules();
    const { organizeTask } = await import("./organize");
    const started = Date.now();
    const result = await organizeTask({
      rawInput: "follow up with the accountant about Q2 taxes",
      timezone: "UTC",
      categories: [
        { id: "11111111-1111-1111-1111-111111111111", name: "Inbox" },
      ],
      preferences: [],
    });
    expect(result.output).toBeNull();
    expect(result.outcome).toBe("fallback");
    expect(result.errorCode).toBe("no_api_key");
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("turns a slow provider into a bounded timeout outcome", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    delete process.env.DEEPSEEK_API_KEY;
    process.env.AI_TIMEOUT_MS = "500";
    vi.doMock("openai", () => ({
      default: class FakeOpenAI {
        chat = {
          completions: {
            create: (_body: unknown, options: { signal: AbortSignal }) =>
              new Promise((_resolve, reject) => {
                options.signal.addEventListener("abort", () => {
                  const error = new Error("aborted");
                  error.name = "AbortError";
                  reject(error);
                });
              }),
          },
        };
      },
    }));
    vi.resetModules();
    const { organizeTask } = await import("./organize");
    const started = Date.now();
    const result = await organizeTask({
      rawInput: "prepare the proposal",
      timezone: "UTC",
      categories: [],
      preferences: [],
    });
    expect(result.outcome).toBe("timeout");
    expect(result.errorCode).toBe("timeout");
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it("successfully parses valid response format with DeepSeek JSON Mode", async () => {
    delete process.env.OPENAI_API_KEY;
    process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
    
    const mockOutput = {
      title: "Cleaned Task Title",
      due_at: null,
      person_client: null,
      category_id: null,
      task_type: null,
      notes: null,
      first_action: "Send email",
      starter_minutes: 5,
      confidence: 0.9,
      first_action_confidence: 0.9,
      needs_details_fields: [],
    };

    vi.doMock("openai", () => ({
      default: class FakeOpenAI {
        chat = {
          completions: {
            create: async (body: any) => {
              expect(body.response_format).toEqual({ type: "json_object" });
              expect(body.model).toBe("deepseek-chat");
              return {
                choices: [
                  {
                    message: {
                      content: JSON.stringify(mockOutput),
                    },
                  },
                ],
              };
            },
          },
        };
      },
    }));

    vi.resetModules();
    const { organizeTask } = await import("./organize");
    const result = await organizeTask({
      rawInput: "Send email",
      timezone: "UTC",
      categories: [],
      preferences: [],
    });
    expect(result.outcome).toBe("success");
    expect(result.output?.title).toBe("Cleaned Task Title");
    expect(result.output?.first_action).toBe("Send email");
    expect(result.model).toBe("deepseek-chat");
  });
});


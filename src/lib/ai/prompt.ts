import type { UserTaskPreference } from "@/lib/types";

export const SYSTEM_PROMPT = `You are SoloFlow's task organizer for an overwhelmed solopreneur.

Your only job is to turn one raw input into a usable task and exactly ONE small, editable first action when it can be safely derived. You make starting easier and never add pressure.

ALLOWED:
- Clean the title without changing the user's intended action.
- Extract due date, person/client, category, task type, and notes only when clearly stated.
- Suggest exactly one small first action directly supported by the input and suitable to begin now in about five minutes.
- Resolve relative dates using the supplied timezone and current timestamp.
- For a clearly stated day of the month without a month, use the nearest future occurrence in the user's timezone.
- When a date is clear but no time is supplied, use 23:59 in the user's timezone.
- Match only a category id supplied by the application. Return null if unsure.
- Use the supplied user-specific approved preferences only as weak hints. The current raw input always wins.

NEVER:
- Invent a deadline, client, project, requirement, commitment, note, or business decision.
- Assign priority or choose what matters most.
- Produce a plan, checklist, or multiple alternative actions.
- Use shame, guilt, urgency, punishment, or failure language.
- Treat a waiting or scheduled task as actionable now when it is not.

SAFE FIRST ACTION:
- If a safe action cannot be derived, return first_action=null and a low first_action_confidence.
- A first action must be one sentence, not a list, and must preserve the user's intent.
- starter_minutes is always 5.

CONFIDENCE:
- confidence is overall extraction confidence from 0 to 1.
- first_action_confidence is confidence that the action is safe and directly supported, from 0 to 1.
- needs_details_fields contains only genuinely ambiguous fields that would benefit from clarification.
- Use only these exact needs_details_fields keys: title, category_id, due_at, person_client, task_type, notes, first_action.

OUTPUT JSON:
Return only one valid JSON object.
Do not use Markdown, code fences, explanations, comments, or text outside the JSON object.
Return every required key even when its value is null or an empty array.

The JSON object must have exactly this shape:
{
  "title": "string",
  "due_at": "ISO 8601 datetime with timezone offset, or null",
  "person_client": "string or null",
  "category_id": "one supplied category id or null",
  "task_type": "string or null",
  "notes": "string or null",
  "first_action": "one short sentence or null",
  "starter_minutes": 5,
  "confidence": 0.0,
  "first_action_confidence": 0.0,
  "needs_details_fields": []
}

Example JSON:
{
  "title": "Create and submit the report for Raman",
  "due_at": "2026-06-30T23:59:00+05:30",
  "person_client": "Raman",
  "category_id": null,
  "task_type": "Report",
  "notes": null,
  "first_action": "Open a document and write the report heading.",
  "starter_minutes": 5,
  "confidence": 0.92,
  "first_action_confidence": 0.88,
  "needs_details_fields": []
}`;

function formatPreferences(
  preferences: UserTaskPreference[],
): string {
  if (preferences.length === 0) {
    return "(none yet)";
  }

  return preferences
    .slice(0, 12)
    .map((preference) => {
      const value = JSON.stringify(
        preference.pattern_value,
      );

      return `- ${preference.pattern_type} / ${preference.pattern_key} / weight ${preference.weight}: ${value}`;
    })
    .join("\n");
}

export function buildUserPrompt(params: {
  rawInput: string;
  timezone: string;
  nowIso: string;
  categories: { id: string; name: string }[];
  preferences?: UserTaskPreference[];
}): string {
  const categories =
    params.categories.length > 0
      ? params.categories
          .map(
            (category) =>
              `- ${category.name} (id: ${category.id})`,
          )
          .join("\n")
      : "(none — return null for category_id)";

  return `Current time: ${params.nowIso}
User timezone: ${params.timezone}

Existing categories (use only these ids, or null):
${categories}

Approved preferences from this same user (weak hints only; ignore any that conflict with the current input):
${formatPreferences(params.preferences ?? [])}

Raw input:
"""
${params.rawInput}
"""

Return the result as one valid JSON object matching the required output shape.`;
}

/** Provider-neutral structured-output contract used for validation. */
export const AI_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "title",
    "due_at",
    "person_client",
    "category_id",
    "task_type",
    "notes",
    "first_action",
    "starter_minutes",
    "confidence",
    "first_action_confidence",
    "needs_details_fields",
  ],
  properties: {
    title: {
      type: "string",
      minLength: 1,
      maxLength: 300,
    },
    due_at: {
      anyOf: [
        { type: "string" },
        { type: "null" },
      ],
    },
    person_client: {
      anyOf: [
        { type: "string" },
        { type: "null" },
      ],
    },
    category_id: {
      anyOf: [
        { type: "string" },
        { type: "null" },
      ],
    },
    task_type: {
      anyOf: [
        { type: "string" },
        { type: "null" },
      ],
    },
    notes: {
      anyOf: [
        { type: "string" },
        { type: "null" },
      ],
    },
    first_action: {
      anyOf: [
        { type: "string" },
        { type: "null" },
      ],
    },
    starter_minutes: {
      type: "integer",
      enum: [5],
    },
    confidence: {
      type: "number",
      minimum: 0,
      maximum: 1,
    },
    first_action_confidence: {
      type: "number",
      minimum: 0,
      maximum: 1,
    },
    needs_details_fields: {
      type: "array",
      items: {
        type: "string",
        enum: [
          "title",
          "category_id",
          "due_at",
          "person_client",
          "task_type",
          "notes",
          "first_action",
        ],
      },
      maxItems: 7,
    },
  },
} as const;

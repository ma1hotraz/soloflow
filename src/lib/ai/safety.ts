import type { AiOutput } from "@/lib/schemas";

export const ORGANIZATION_CONFIDENCE_THRESHOLD = 0.5;
export const FIRST_ACTION_CONFIDENCE_THRESHOLD = 0.65;

/**
 * Applies deterministic safety rules after structured model validation.
 * A low-confidence or list-like suggestion is never shown as a first action.
 */
export function safeAiOutput(output: AiOutput): AiOutput {
  const firstAction =
    output.first_action &&
    output.first_action_confidence >= FIRST_ACTION_CONFIDENCE_THRESHOLD &&
    !/[\n\r•]|(?:^|\s)\d+[.)]\s/.test(output.first_action)
      ? output.first_action.trim()
      : null;

  return {
    ...output,
    first_action: firstAction,
    starter_minutes: 5,
  };
}

export function outputNeedsDetails(output: AiOutput): boolean {
  return (
    output.needs_details_fields.length > 0 ||
    output.confidence < ORGANIZATION_CONFIDENCE_THRESHOLD
  );
}

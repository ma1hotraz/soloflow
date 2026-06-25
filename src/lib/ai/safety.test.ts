import { describe, expect, it } from "vitest";
import type { AiOutput } from "@/lib/schemas";
import { outputNeedsDetails, safeAiOutput } from "./safety";

function output(overrides: Partial<AiOutput> = {}): AiOutput {
  return {
    title: "Prepare the proposal",
    due_at: null,
    person_client: null,
    category_id: null,
    task_type: null,
    notes: null,
    first_action: "Open the proposal document",
    starter_minutes: 5,
    confidence: 0.9,
    first_action_confidence: 0.9,
    needs_details_fields: [],
    ...overrides,
  };
}

describe("deterministic AI safety", () => {
  it("hides low-confidence first actions", () => {
    expect(
      safeAiOutput(output({ first_action_confidence: 0.2 })).first_action,
    ).toBeNull();
  });

  it("rejects list-like actions and keeps exactly one safe sentence", () => {
    expect(
      safeAiOutput(output({ first_action: "1. Open the file\n2. Write the outline" }))
        .first_action,
    ).toBeNull();
    expect(safeAiOutput(output()).first_action).toBe("Open the proposal document");
  });

  it("marks low confidence or missing details as needing clarification", () => {
    expect(outputNeedsDetails(output({ confidence: 0.2 }))).toBe(true);
    expect(
      outputNeedsDetails(output({ needs_details_fields: ["person_client"] })),
    ).toBe(true);
    expect(outputNeedsDetails(output())).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  aiOutputSchema,
  createTaskSchema,
  startSessionSchema,
  stopSessionSchema,
  updateTaskSchema,
} from "./schemas";

describe("SoloFlow schemas", () => {
  it("rejects empty task input and trims valid input", () => {
    expect(createTaskSchema.safeParse({ raw_input: "" }).success).toBe(false);
    const result = createTaskSchema.parse({ raw_input: "  call the bank  " });
    expect(result.raw_input).toBe("call the bank");
  });

  it("enforces task input and update rules", () => {
    expect(createTaskSchema.safeParse({ raw_input: "a".repeat(2001) }).success).toBe(false);
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ due_at: "not-a-date" }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ resolve_details: true }).success).toBe(true);
  });

  it("defaults a focus session to five minutes and validates elapsed time", () => {
    const session = startSessionSchema.parse({
      task_id: "11111111-1111-1111-1111-111111111111",
    });
    expect(session.planned_minutes).toBe(5);
    expect(stopSessionSchema.safeParse({ outcome: "completed", elapsed_seconds: 300 }).success).toBe(true);
  });

  it("accepts only valid structured AI output", () => {
    expect(
      aiOutputSchema.safeParse({
        title: "Email the supplier about the invoice",
        due_at: null,
        person_client: "Supplier",
        category_id: null,
        task_type: "email",
        notes: null,
        first_action: "Open the last invoice email and hit reply",
        starter_minutes: 5,
        confidence: 0.82,
        first_action_confidence: 0.7,
        needs_details_fields: [],
      }).success,
    ).toBe(true);
    expect(
      aiOutputSchema.safeParse({
        title: "x",
        due_at: null,
        person_client: null,
        category_id: null,
        task_type: null,
        notes: null,
        first_action: null,
        starter_minutes: 5,
        confidence: 1.5,
        first_action_confidence: 0.5,
        needs_details_fields: [],
      }).success,
    ).toBe(false);
    expect(
      aiOutputSchema.safeParse({
        title: "x",
        due_at: null,
        person_client: null,
        category_id: null,
        task_type: null,
        notes: null,
        first_action: null,
        starter_minutes: 10,
        confidence: 0.5,
        first_action_confidence: 0.5,
        needs_details_fields: ["priority"],
      }).success,
    ).toBe(false);
  });
});

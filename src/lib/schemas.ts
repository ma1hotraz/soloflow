import { z } from "zod";

export const createTaskSchema = z.object({
  raw_input: z.string().trim().min(1, "Type something first").max(2000),
  timezone: z.string().trim().max(100).optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const executionStatusSchema = z.enum(["to_do", "in_progress", "done"]);
export const organizationStateSchema = z.enum([
  "organized",
  "needs_details",
  "unsorted",
]);
export const firstActionStateSchema = z.enum([
  "suggested",
  "accepted",
  "edited",
  "skipped",
]);

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    category_id: z.string().uuid().nullable().optional(),
    due_at: z.string().datetime({ offset: true }).nullable().optional(),
    person_client: z.string().trim().max(200).nullable().optional(),
    task_type: z.string().trim().max(100).nullable().optional(),
    notes: z.string().trim().max(5000).nullable().optional(),
    first_action: z.string().trim().max(500).nullable().optional(),
    first_action_state: firstActionStateSchema.nullable().optional(),
    starter_minutes: z.number().int().min(1).max(60).optional(),
    execution_status: executionStatusSchema.optional(),
    organization_state: organizationStateSchema.optional(),
    /** Explicit user confirmation that remaining ambiguity is resolved. */
    resolve_details: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "No fields to update",
  });
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
});
export const renameCategorySchema = createCategorySchema;

export const startSessionSchema = z.object({
  task_id: z.string().uuid(),
  planned_minutes: z.number().int().min(1).max(60).default(5),
  continuation: z.boolean().default(false),
});

export const stopSessionSchema = z.object({
  outcome: z.enum(["completed", "stopped"]),
  progress_note: z.string().trim().max(1000).nullable().optional(),
  elapsed_seconds: z.number().int().min(0).max(24 * 60 * 60).optional(),
});

export const updateProfileSchema = z
  .object({
    timezone: z.string().trim().min(1).max(100).optional(),
    business_name: z.string().trim().max(120).nullable().optional(),
    motivation_feedback: z.boolean().optional(),
    shared_model_consent: z.boolean().optional(),
    onboarded: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "No fields to update",
  });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/** Strict structured output contract for OpenAI Responses API. */
export const aiOutputSchema = z.object({
  title: z.string().trim().min(1).max(300),
  due_at: z.string().nullable(),
  person_client: z.string().trim().max(200).nullable(),
  category_id: z.string().nullable(),
  task_type: z.string().trim().max(100).nullable(),
  notes: z.string().trim().max(5000).nullable(),
  first_action: z.string().trim().max(500).nullable(),
  starter_minutes: z.literal(5),
  confidence: z.number().min(0).max(1),
  first_action_confidence: z.number().min(0).max(1),
  needs_details_fields: z
    .array(
      z.enum([
        "title",
        "category_id",
        "due_at",
        "person_client",
        "task_type",
        "notes",
        "first_action",
      ]),
    )
    .max(7),
});
export type AiOutput = z.infer<typeof aiOutputSchema>;

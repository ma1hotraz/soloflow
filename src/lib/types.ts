export type ExecutionStatus = "to_do" | "in_progress" | "done";
export type OrganizationState = "organized" | "needs_details" | "unsorted";
export type FirstActionState = "suggested" | "accepted" | "edited" | "skipped";
export type FocusSessionOutcome = "completed" | "stopped";
export type EventSource = "user" | "ai" | "system";
export type AiOutcome = "success" | "timeout" | "error" | "fallback";

export interface Category {
  id: string;
  user_id: string;
  name: string;
  is_inbox: boolean;
  created_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  raw_input: string;
  title: string;
  category_id: string | null;
  due_at: string | null;
  person_client: string | null;
  task_type: string | null;
  notes: string | null;
  first_action: string | null;
  first_action_state: FirstActionState | null;
  first_action_shown_at: string | null;
  starter_minutes: number;
  execution_status: ExecutionStatus;
  organization_state: OrganizationState;
  ai_confidence: number | null;
  needs_details_fields: string[] | null;
  started_at: string | null;
  completed_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskAiRun {
  id: string;
  task_id: string;
  user_id: string;
  input_snapshot: string;
  output_json: unknown | null;
  confidence: number | null;
  first_action_confidence: number | null;
  first_action_shown: boolean;
  latency_ms: number;
  outcome: AiOutcome;
  model: string | null;
  error_code: string | null;
  retry_of_run_id: string | null;
  created_at: string;
}

export interface TaskEvent {
  id: string;
  task_id: string;
  user_id: string;
  event_type: string;
  source: EventSource;
  before_json: unknown | null;
  after_json: unknown | null;
  created_at: string;
}

export interface FocusSession {
  id: string;
  task_id: string;
  user_id: string;
  planned_minutes: number;
  started_at: string;
  ended_at: string | null;
  outcome: FocusSessionOutcome | null;
  progress_note: string | null;
  elapsed_seconds: number | null;
  created_at: string;
}

export interface Milestone {
  id: string;
  user_id: string;
  key: string;
  unlocked_at: string;
}

export interface Profile {
  id: string;
  timezone: string;
  business_name: string | null;
  motivation_feedback: boolean;
  shared_model_consent: boolean;
  onboarded: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserTaskPreference {
  id: string;
  user_id: string;
  pattern_type: string;
  pattern_key: string;
  pattern_value: unknown;
  weight: number;
  updated_at: string;
}

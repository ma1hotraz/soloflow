/** Milestone keys (spec section 06). Append-only — never reuse a key. */
export const MILESTONE_KEYS = {
  FIRST_TASK_STARTED: "first_task_started",
  RETURNED_TO_STUCK_TASK: "returned_to_stuck_task",
  FIVE_SMALL_STEPS: "five_small_steps_completed",
  INBOX_CLEARED: "inbox_cleared",
} as const;

export type MilestoneKey = (typeof MILESTONE_KEYS)[keyof typeof MILESTONE_KEYS];

export const MILESTONE_COPY: Record<MilestoneKey, { title: string; body: string }> = {
  first_task_started: {
    title: "You started.",
    body: "That was the hardest part. One step is real momentum.",
  },
  returned_to_stuck_task: {
    title: "You came back.",
    body: "Returning to something hard takes quiet courage.",
  },
  five_small_steps_completed: {
    title: "Five small steps.",
    body: "Little moves add up. Look how far you've come.",
  },
  inbox_cleared: {
    title: "A clear inbox.",
    body: "Enjoy the quiet. You've earned the calm.",
  },
};

/** Gentle, no-guilt motivation copy used across the app (spec section 06). */
export const MOTIVATION = {
  unloadCta: "Unload",
  unloadPlaceholder: "What feels heavy right now?",
  sessionStarted: "One step moved forward.",
  sessionStopped: "Progress counts, even partial. Rest is allowed.",
  taskDone: "Done. Let it go.",
  inboxEmpty: "Nothing heavy right now. Enjoy the quiet.",
  reflectionIntro: "Here's the momentum you built this week.",
} as const;

export const DEFAULT_STARTER_MINUTES = 5;
export const INBOX_NAME = "Inbox";

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, History, Loader2, Play, RotateCcw, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { dueLabel } from "@/lib/time";
import type { Category, FocusSession, Profile, Task, TaskAiRun, TaskEvent } from "@/lib/types";
import type { AiOutput } from "@/lib/schemas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type TaskPatch = Partial<Task> & { resolve_details?: boolean };
type TaskResponse = {
  task: Task;
  events: TaskEvent[];
  ai_runs: TaskAiRun[];
  sessions: FocusSession[];
};

function toLocalDateTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export default function TaskDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [task, setTask] = useState<Task | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [aiRuns, setAiRuns] = useState<TaskAiRun[]>([]);
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [error, setError] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [savingAction, setSavingAction] = useState(false);
  const [editingAction, setEditingAction] = useState(false);
  const [actionDraft, setActionDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [proposal, setProposal] = useState<AiOutput | null>(null);
  const [proposalRunId, setProposalRunId] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [applyingProposal, setApplyingProposal] = useState(false);
  const [motivationEnabled, setMotivationEnabled] = useState(true);
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  );
  const pollCancelled = useRef(false);

  const loadTask = useCallback(async () => {
    const response = await api.get<TaskResponse>(`/api/tasks/${id}`);
    setTask(response.task);
    setEvents(response.events);
    setAiRuns(response.ai_runs);
    setSessions(response.sessions);
    return response;
  }, [id]);

  useEffect(() => {
    pollCancelled.current = false;
    (async () => {
      try {
        setError(false);
        const [taskResponse, categoryResponse, userResponse] = await Promise.all([
          loadTask(),
          api.get<{ categories: Category[] }>("/api/categories"),
          api.get<{ profile: Profile }>("/api/user").catch(() => null),
        ]);
        setCategories(categoryResponse.categories);
        if (userResponse) {
          setMotivationEnabled(userResponse.profile.motivation_feedback);
          setTimezone(userResponse.profile.timezone);
        }

        // Initial AI work runs after task creation. Poll briefly, then stop and
        // leave the fully usable fallback task visible if AI is slow or fails.
        if (
          taskResponse.task.organization_state === "unsorted" &&
          taskResponse.ai_runs.length === 0
        ) {
          setOrganizing(true);
          for (let attempt = 0; attempt < 6 && !pollCancelled.current; attempt += 1) {
            await new Promise((resolve) => window.setTimeout(resolve, 500));
            const next = await loadTask();
            if (
              next.ai_runs.length > 0 ||
              next.task.organization_state !== "unsorted"
            ) {
              break;
            }
          }
          if (!pollCancelled.current) setOrganizing(false);
        }
      } catch {
        setError(true);
        setOrganizing(false);
      }
    })();
    return () => {
      pollCancelled.current = true;
    };
  }, [loadTask]);

  async function patch(fields: TaskPatch, successMessage?: string) {
    try {
      const { task: updated } = await api.patch<{ task: Task }>(`/api/tasks/${id}`, fields);
      setTask(updated);
      if (successMessage) toast.success(successMessage);
      return updated;
    } catch {
      toast.error("Couldn't save that change.");
      await loadTask().catch(() => undefined);
      throw new Error("Save failed");
    }
  }

  async function retryOrganization() {
    setRetrying(true);
    setProposal(null);
    setProposalRunId(null);
    try {
      const response = await api.post<{
        task: Task;
        proposal?: AiOutput;
        proposal_run_id?: string;
        ai: { outcome: string };
      }>(`/api/tasks/${id}/organize`, { apply: false });
      setTask(response.task);
      if (response.proposal && response.proposal_run_id) {
        setProposal(response.proposal);
        setProposalRunId(response.proposal_run_id);
      } else {
        toast.message("No safe suggestion yet. You can still start for five minutes.");
      }
      await loadTask();
    } catch {
      toast.error("Couldn't retry organization.");
    } finally {
      setRetrying(false);
    }
  }

  async function applyProposal() {
    if (!proposalRunId || applyingProposal) return;
    setApplyingProposal(true);
    try {
      const { task: updated } = await api.post<{ task: Task }>(`/api/tasks/${id}/organize`, {
        accept_run_id: proposalRunId,
      });
      setTask(updated);
      setProposal(null);
      setProposalRunId(null);
      if (motivationEnabled) toast.success("Suggestion applied.");
      await loadTask();
    } catch {
      toast.error("Couldn't apply that suggestion.");
    } finally {
      setApplyingProposal(false);
    }
  }

  async function updateFirstAction(state: "accepted" | "edited" | "skipped") {
    if (!task) return;
    setSavingAction(true);
    try {
      const body: { state: string; first_action?: string } = { state };
      if (state === "edited") body.first_action = actionDraft.trim();
      const { task: updated } = await api.post<{ task: Task }>(
        `/api/tasks/${id}/first-action`,
        body,
      );
      setTask(updated);
      setEditingAction(false);
      await loadTask();
    } catch {
      toast.error("Couldn't update the first step.");
    } finally {
      setSavingAction(false);
    }
  }

  async function remove() {
    try {
      await api.delete(`/api/tasks/${id}`);
      toast.success("Removed.");
      router.push("/tasks");
    } catch {
      toast.error("Couldn't delete that.");
    }
  }

  if (error) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">Couldn't load this task.</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => loadTask().then(() => setError(false))}>Retry</Button>
          <Button onClick={() => router.push("/tasks")}>Back to tasks</Button>
        </div>
      </div>
    );
  }

  if (!task) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-32" />
        <Skeleton className="h-56" />
      </div>
    );
  }

  const isDone = task.execution_status === "done";
  const due = dueLabel(task.due_at, timezone);
  const categoryName = (categoryId: string | null) =>
    categories.find((category) => category.id === categoryId)?.name ??
    (categoryId ? "Unknown category" : "None");
  const proposalChanges = proposal
    ? [
        { label: "Title", current: task.title, proposed: proposal.title },
        {
          label: "Category",
          current: categoryName(task.category_id),
          proposed: categoryName(proposal.category_id ?? task.category_id),
        },
        {
          label: "Due date",
          current: task.due_at ? new Date(task.due_at).toLocaleString() : "None",
          proposed: proposal.due_at
            ? new Date(proposal.due_at).toLocaleString()
            : "None",
        },
        {
          label: "Person / client",
          current: task.person_client ?? "None",
          proposed: proposal.person_client ?? "None",
        },
        {
          label: "Task type",
          current: task.task_type ?? "None",
          proposed: proposal.task_type ?? "None",
        },
        {
          label: "Notes",
          current: task.notes ?? "None",
          proposed: proposal.notes ?? "None",
        },
        {
          label: "First step",
          current: task.first_action ?? "None",
          proposed: proposal.first_action ?? "None",
        },
      ].filter((change) => change.current !== change.proposed)
    : [];

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {organizing && (
            <Badge variant="outline" className="gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Organizing</Badge>
          )}
          {!organizing && task.organization_state === "unsorted" && (
            <Badge variant="secondary">Unsorted — ready to retry</Badge>
          )}
          {task.organization_state === "needs_details" && <Badge variant="secondary">Needs details</Badge>}
          {isDone && <Badge>Done</Badge>}
          {due && <span className="text-xs text-muted-foreground">{due}</span>}
        </div>
        <Label htmlFor="task-title" className="sr-only">Task title</Label>
        <Input
          id="task-title"
          value={task.title}
          onChange={(event) => setTask({ ...task, title: event.target.value })}
          onBlur={() => void patch({ title: task.title })}
          className="border-none px-0 text-2xl font-semibold shadow-none focus-visible:ring-0"
        />
      </header>

      <Card>
        <CardHeader><CardTitle className="text-base">Your first small step</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {editingAction ? (
            <div className="space-y-2">
              <Textarea value={actionDraft} onChange={(event) => setActionDraft(event.target.value)} autoFocus />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => updateFirstAction("edited")} disabled={savingAction || !actionDraft.trim()}>Save step</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditingAction(false)}>Cancel</Button>
              </div>
            </div>
          ) : task.first_action && task.first_action_state !== "skipped" ? (
            <>
              <p>{task.first_action}</p>
              <div className="flex flex-wrap gap-2">
                {task.first_action_state !== "accepted" && (
                  <Button size="sm" variant="outline" onClick={() => updateFirstAction("accepted")} disabled={savingAction}>Looks right</Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => { setActionDraft(task.first_action ?? ""); setEditingAction(true); }}>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => updateFirstAction("skipped")} disabled={savingAction}>Skip</Button>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                No first step yet. You can still start for five minutes or create one yourself.
              </p>
              <Button size="sm" variant="outline" onClick={() => { setActionDraft(""); setEditingAction(true); }}>Create a first step</Button>
            </div>
          )}
        </CardContent>
      </Card>

      {proposal && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Review suggested changes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {proposalChanges.length === 0 ? (
              <p className="text-muted-foreground">No changes are needed.</p>
            ) : (
              <div className="space-y-3">
                {proposalChanges.map((change) => (
                  <div key={change.label} className="rounded-lg border p-3">
                    <p className="font-medium">{change.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Current: {change.current}
                    </p>
                    <p className="mt-1">Suggested: {change.proposed}</p>
                  </div>
                ))}
              </div>
            )}
            {proposal.needs_details_fields.length > 0 && (
              <p className="text-muted-foreground">
                Could use clarity on {proposal.needs_details_fields.join(", ")}.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={applyProposal} disabled={proposalChanges.length === 0 || applyingProposal}>
                {applyingProposal ? <><Loader2 className="h-4 w-4 animate-spin" /> Applying</> : "Apply suggestion"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setProposal(null);
                  setProposalRunId(null);
                }}
              >
                Keep current task
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Category</Label>
              <Select value={task.category_id ?? undefined} onValueChange={(value) => void patch({ category_id: value })}>
                <SelectTrigger><SelectValue placeholder="Choose a category" /></SelectTrigger>
                <SelectContent>{categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="due">Due date</Label>
              <Input
                id="due"
                type="datetime-local"
                value={toLocalDateTime(task.due_at)}
                onChange={(event) => {
                  const value = event.target.value;
                  void patch({ due_at: value ? new Date(value).toISOString() : null });
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="person">Person / client</Label>
              <Input id="person" value={task.person_client ?? ""} onChange={(event) => setTask({ ...task, person_client: event.target.value })} onBlur={() => void patch({ person_client: task.person_client || null })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="type">Task type</Label>
              <Input id="type" value={task.task_type ?? ""} onChange={(event) => setTask({ ...task, task_type: event.target.value })} onBlur={() => void patch({ task_type: task.task_type || null })} />
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={task.execution_status} onValueChange={(value) => void patch({ execution_status: value as Task["execution_status"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="to_do">To do</SelectItem>
                  <SelectItem value="in_progress">In progress</SelectItem>
                  <SelectItem value="done">Done</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Organization state</Label>
              <Select value={task.organization_state} onValueChange={(value) => void patch({ organization_state: value as Task["organization_state"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="organized">Organized</SelectItem>
                  <SelectItem value="needs_details">Needs details</SelectItem>
                  <SelectItem value="unsorted">Unsorted</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="minutes">Starter minutes</Label>
              <Input id="minutes" type="number" min={1} max={60} value={task.starter_minutes} onChange={(event) => setTask({ ...task, starter_minutes: Number(event.target.value) || 5 })} onBlur={() => void patch({ starter_minutes: task.starter_minutes })} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" value={task.notes ?? ""} onChange={(event) => setTask({ ...task, notes: event.target.value })} onBlur={() => void patch({ notes: task.notes || null })} />
          </div>
          {task.organization_state === "needs_details" && (
            <div className="rounded-lg border bg-muted/40 p-3">
              <p className="text-sm text-muted-foreground">
                Still marked as needing: {(task.needs_details_fields ?? []).join(", ") || "your confirmation"}.
              </p>
              <Button className="mt-2" size="sm" variant="outline" onClick={() => void patch({ resolve_details: true }, "Details resolved.")}>Mark details resolved</Button>
            </div>
          )}
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">What you typed</summary>
            <p className="mt-2 whitespace-pre-wrap rounded-lg bg-muted px-3 py-2">{task.raw_input}</p>
          </details>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        {!isDone ? (
          <>
            <Button onClick={() => router.push(`/focus/${id}`)} size="lg"><Play className="h-4 w-4" /> {task.execution_status === "in_progress" ? "Resume" : `Start for ${task.starter_minutes} minutes`}</Button>
            <Button variant="outline" onClick={() => api.post(`/api/tasks/${id}/complete`).then(loadTask).then(() => motivationEnabled && toast.success("Done. Let it go.")).catch(() => toast.error("Couldn't complete."))}><Check className="h-4 w-4" /> Mark task complete</Button>
          </>
        ) : (
          <>
            <Badge className="px-3 py-1">Completed</Badge>
            <Button variant="outline" onClick={() => void patch({ execution_status: "to_do" }, "Reopened. Start again when ready.")}>Reopen</Button>
          </>
        )}
        <Button variant="ghost" onClick={retryOrganization} disabled={retrying || organizing || applyingProposal}>
          {retrying ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Retry organization
        </Button>
        <Button variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete</Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4" /> History</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {events.length === 0 && aiRuns.length === 0 && sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Changes will appear here as you work with this task.</p>
          ) : (
            <>
              <HistoryList title="Task activity" items={events.map((event) => ({ id: event.id, label: event.event_type.replace(/_/g, " "), time: event.created_at }))} />
              <HistoryList title="AI runs" items={aiRuns.map((run) => ({ id: run.id, label: `${run.outcome}${run.error_code ? ` — ${run.error_code}` : ""} (${run.latency_ms}ms)`, time: run.created_at }))} />
              <HistoryList title="Focus sessions" items={sessions.map((session) => ({ id: session.id, label: session.outcome ? `${session.outcome} — ${session.elapsed_seconds ?? 0}s` : "in progress", time: session.started_at }))} />
            </>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription>It will be removed from your lists. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction onClick={remove}>Delete</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function HistoryList({ title, items }: { title: string; items: { id: string; label: string; time: string }[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
      <ul className="space-y-2 text-sm">
        {items.map((item) => (
          <li key={item.id} className="flex items-center justify-between gap-3 text-muted-foreground">
            <span className="capitalize">{item.label}</span>
            <time className="shrink-0" dateTime={item.time}>{new Date(item.time).toLocaleString()}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}

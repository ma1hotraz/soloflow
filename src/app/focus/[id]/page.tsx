"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { MOTIVATION } from "@/lib/constants";
import type { FocusSession, Profile, Task } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

export default function FocusPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const taskId = params.id;

  const [task, setTask] = useState<Task | null>(null);
  const [session, setSession] = useState<FocusSession | null>(null);
  const [remaining, setRemaining] = useState(5 * 60);
  const [note, setNote] = useState("");
  const [showChoices, setShowChoices] = useState(false);
  const [ending, setEnding] = useState(false);
  const [startError, setStartError] = useState(false);
  const [motivationEnabled, setMotivationEnabled] = useState(true);
  const startedRef = useRef(false);

  const startSession = useCallback(async (continuation = false) => {
    const response = await api.post<{ session: FocusSession }>("/api/sessions", {
      task_id: taskId,
      planned_minutes: task?.starter_minutes ?? 5,
      continuation,
    });
    const nextSession = response.session;
    setSession(nextSession);
    const total = nextSession.planned_minutes * 60;
    const elapsed = Math.max(
      0,
      Math.floor((Date.now() - new Date(nextSession.started_at).getTime()) / 1000),
    );
    setRemaining(Math.max(0, total - elapsed));
    setShowChoices(false);
    setNote("");
  }, [taskId, task?.starter_minutes]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    (async () => {
      try {
        const [{ task: loadedTask }, userData] = await Promise.all([
          api.get<{ task: Task }>(`/api/tasks/${taskId}`),
          api.get<{ profile: Profile }>("/api/user").catch(() => null),
        ]);
        setTask(loadedTask);
        if (userData) setMotivationEnabled(userData.profile.motivation_feedback);
        const { session: started } = await api.post<{ session: FocusSession }>(
          "/api/sessions",
          { task_id: taskId, planned_minutes: loadedTask.starter_minutes || 5 },
        );
        setSession(started);
        const total = started.planned_minutes * 60;
        const elapsed = Math.max(
          0,
          Math.floor((Date.now() - new Date(started.started_at).getTime()) / 1000),
        );
        setRemaining(Math.max(0, total - elapsed));
      } catch {
        setStartError(true);
      }
    })();
  }, [taskId]);

  useEffect(() => {
    if (!session || showChoices || remaining <= 0) return;
    const timer = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session, showChoices, remaining]);

  useEffect(() => {
    if (remaining === 0 && session) setShowChoices(true);
  }, [remaining, session]);

  const endSession = useCallback(
    async (outcome: "completed" | "stopped") => {
      if (!session) throw new Error("Session is not ready");
      const total = session.planned_minutes * 60;
      const elapsed = Math.max(0, total - remaining);
      return api.patch<{ session: FocusSession }>(`/api/sessions/${session.id}`, {
        outcome,
        progress_note: note.trim() || null,
        elapsed_seconds: elapsed,
      });
    },
    [session, note, remaining],
  );

  async function madeProgress() {
    if (ending) return;
    setEnding(true);
    try {
      await endSession("completed");
      if (motivationEnabled) toast.success("You moved this forward.");
      router.push(`/tasks/${taskId}`);
    } catch {
      toast.error("Couldn't save that. Try again?");
      setEnding(false);
    }
  }

  async function stopForNow() {
    if (ending) return;
    setEnding(true);
    try {
      await endSession("stopped");
      if (motivationEnabled) toast.success(MOTIVATION.sessionStopped);
      router.push(`/tasks/${taskId}`);
    } catch {
      toast.error("Couldn't save that. Try again?");
      setEnding(false);
    }
  }

  async function continueForFive() {
    if (ending) return;
    if (remaining > 0) {
      setShowChoices(false);
      return;
    }
    setEnding(true);
    try {
      await endSession("completed");
      setSession(null);
      await startSession(true);
      if (motivationEnabled) toast.success("Five focused minutes completed. Keep going if it helps.");
    } catch {
      toast.error("Couldn't continue the session.");
    } finally {
      setEnding(false);
    }
  }

  if (startError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-muted-foreground">Couldn't start a session.</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.location.reload()}>Retry</Button>
          <Button onClick={() => router.push(`/tasks/${taskId}`)}>Back to task</Button>
        </div>
      </div>
    );
  }

  if (!task || !session) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-20 w-52" />
      </div>
    );
  }

  const totalSeconds = session.planned_minutes * 60;
  const minutes = Math.floor(remaining / 60).toString().padStart(2, "0");
  const seconds = (remaining % 60).toString().padStart(2, "0");
  const progress = ((totalSeconds - remaining) / totalSeconds) * 100;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-6 py-10 text-center">
      <div className="max-w-lg space-y-2">
        <p className="text-sm font-medium text-primary">Just five minutes</p>
        <h1 className="text-2xl font-semibold">{task.title}</h1>
        {task.first_action && task.first_action_state !== "skipped" && (
          <p className="text-muted-foreground">First step: {task.first_action}</p>
        )}
      </div>

      <div className="w-full max-w-xs space-y-3" aria-live="polite">
        <div className="font-mono text-6xl tabular-nums" aria-label={`${minutes} minutes ${seconds} seconds remaining`}>
          {minutes}:{seconds}
        </div>
        <Progress value={progress} aria-label="Focus session progress" />
        {remaining === 0 && (
          <p className="text-sm text-muted-foreground">
            Five minutes are complete. That start counts.
          </p>
        )}
      </div>

      {!showChoices ? (
        <div className="flex flex-col items-center gap-3">
          <Button size="lg" onClick={() => setShowChoices(true)} disabled={ending}>
            I made progress
          </Button>
          <Button variant="ghost" onClick={() => setShowChoices(true)} disabled={ending}>
            Stop for now
          </Button>
        </div>
      ) : (
        <div className="w-full max-w-md space-y-4 rounded-xl border bg-card p-5 text-left">
          <div className="space-y-1 text-center">
            <h2 className="font-semibold">What feels right now?</h2>
            <p className="text-sm text-muted-foreground">
              Any choice is valid. The task stays available to resume.
            </p>
          </div>
          <Textarea
            aria-label="Optional progress note"
            placeholder="Anything you want to remember for next time? (optional)"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="resize-none"
          />
          <div className="grid gap-2 sm:grid-cols-3">
            <Button onClick={madeProgress} disabled={ending}>Made progress</Button>
            <Button variant="outline" onClick={continueForFive} disabled={ending}>Continue</Button>
            <Button variant="ghost" onClick={stopForNow} disabled={ending}>Stop for now</Button>
          </div>
        </div>
      )}
    </main>
  );
}

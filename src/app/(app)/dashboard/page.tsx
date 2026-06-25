"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight, Loader2, Play, Sparkles } from "lucide-react";
import { api } from "@/lib/api-client";
import { MILESTONE_COPY, MOTIVATION, type MilestoneKey } from "@/lib/constants";
import type { Milestone, Task } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";

interface DashboardData {
  in_progress: Task[];
  recent_tasks: Task[];
  todays_progress: {
    tasks_started: number;
    small_steps_completed: number;
    resumed_tasks: number;
    focus_sessions: number;
    tasks_completed: number;
  };
  clarity_score: number;
  state_counts: { organized: number; needs_details: number; unsorted: number };
  needs_details_count: number;
  unsorted_count: number;
  inbox_open_count: number;
  milestones: Milestone[];
  motivation_feedback: boolean;
}

export default function DashboardPage() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState(false);

  async function load() {
    try {
      setError(false);
      setData(await api.get<DashboardData>("/api/dashboard"));
    } catch {
      setError(true);
    }
  }

  useEffect(() => { void load(); }, []);

  async function unload(event: React.FormEvent) {
    event.preventDefault();
    const raw = input.trim();
    if (!raw) return;
    setSubmitting(true);
    try {
      const { task } = await api.post<{ task: Task }>("/api/tasks", { raw_input: raw });
      setInput("");
      router.push(`/tasks/${task.id}`);
    } catch {
      toast.error("Could not save that. Try once more?");
      setSubmitting(false);
    }
  }

  const movement = data
    ? data.todays_progress.tasks_started +
      data.todays_progress.small_steps_completed +
      data.todays_progress.resumed_tasks +
      data.todays_progress.tasks_completed
    : 0;

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{MOTIVATION.unloadPlaceholder}</h1>
        <p className="text-sm text-muted-foreground">Put it down exactly as it is. One small way forward will follow.</p>
      </header>

      <form onSubmit={unload} className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
        <Textarea
          autoFocus
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="e.g. I keep avoiding the client proposal and do not know where to begin"
          className="min-h-32 resize-none border-0 bg-transparent text-base shadow-none focus-visible:ring-0"
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") void unload(event);
          }}
        />
        <div className="flex items-center justify-between border-t pt-3">
          <p className="text-xs text-muted-foreground">⌘/Ctrl + Enter</p>
          <Button type="submit" disabled={submitting || !input.trim()} size="lg">
            {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving</> : <>{MOTIVATION.unloadCta} <ArrowRight className="h-4 w-4" /></>}
          </Button>
        </div>
      </form>

      {error ? (
        <Card><CardContent className="flex items-center justify-between py-4"><p className="text-sm text-muted-foreground">Couldn't load your overview.</p><Button variant="outline" size="sm" onClick={load}>Retry</Button></CardContent></Card>
      ) : !data ? (
        <div className="space-y-3"><Skeleton className="h-36" /><div className="grid gap-3 sm:grid-cols-3"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div></div>
      ) : (
        <>
          <section className="rounded-2xl border bg-card p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Today&apos;s progress</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {movement > 0 ? "You created visible movement today." : "No score to chase. One small start is ready whenever you are."}
                </p>
              </div>
              <div className="rounded-full bg-primary/10 p-3 text-primary"><Sparkles className="h-5 w-5" /></div>
            </div>
            <Progress className="mt-5" value={Math.min(100, movement * 25)} aria-label="Today&apos;s visible progress" />
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <ProgressStat label="Tasks started" value={data.todays_progress.tasks_started} />
              <ProgressStat label="Small steps" value={data.todays_progress.small_steps_completed} />
              <ProgressStat label="Returned to" value={data.todays_progress.resumed_tasks} />
              <ProgressStat label="Focus sessions" value={data.todays_progress.focus_sessions} />
              <ProgressStat label="Tasks completed" value={data.todays_progress.tasks_completed} />
            </div>
          </section>

          {data.in_progress.length > 0 ? (
            <section className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground">Continue where you left off</h2>
              {data.in_progress.slice(0, 3).map((task) => (
                <Card key={task.id} className="transition-colors hover:border-primary">
                  <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <Link href={`/tasks/${task.id}`} className="min-w-0"><p className="truncate font-medium">{task.title}</p>{task.first_action && <p className="mt-1 truncate text-sm text-muted-foreground">{task.first_action}</p>}</Link>
                    <Button asChild size="sm"><Link href={`/focus/${task.id}`}><Play className="h-4 w-4" /> Resume</Link></Button>
                  </CardContent>
                </Card>
              ))}
            </section>
          ) : data.recent_tasks.find((task) => task.execution_status !== "done") ? (
            <section className="space-y-3">
              <h2 className="text-sm font-medium text-muted-foreground">One action is ready</h2>
              {data.recent_tasks.filter((task) => task.execution_status !== "done").slice(0, 1).map((task) => (
                <Card key={task.id}><CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><Link href={`/tasks/${task.id}`} className="min-w-0"><p className="truncate font-medium">{task.title}</p>{task.first_action && task.first_action_state !== "skipped" && <p className="mt-1 truncate text-sm text-muted-foreground">{task.first_action}</p>}</Link><Button asChild size="sm"><Link href={`/focus/${task.id}`}><Play className="h-4 w-4" /> Start for {task.starter_minutes} minutes</Link></Button></CardContent></Card>
              ))}
            </section>
          ) : null}

          <section className="grid gap-3 sm:grid-cols-4">
            <StatLink href="/tasks" label="Workspace clarity" value={`${data.clarity_score}%`} />
            <StatLink href="/tasks" label="Organized" value={data.state_counts.organized} />
            <StatLink href="/needs-details" label="Needs details" value={data.state_counts.needs_details} />
            <StatLink href="/tasks" label="Unsorted" value={data.state_counts.unsorted} />
          </section>

          {data.milestones.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between"><h2 className="text-sm font-medium text-muted-foreground">Milestones</h2><Link href="/reflection" className="text-xs text-primary hover:underline">See reflection</Link></div>
              <div className="grid gap-3 sm:grid-cols-2">
                {data.milestones.slice(0, 2).map((milestone) => {
                  const copy = MILESTONE_COPY[milestone.key as MilestoneKey];
                  if (!copy) return null;
                  return <Card key={milestone.id} className="border-primary/20 bg-primary/5"><CardContent className="py-4"><p className="font-medium">{copy.title}</p><p className="mt-1 text-sm text-muted-foreground">{copy.body}</p></CardContent></Card>;
                })}
              </div>
            </section>
          )}

          {data.recent_tasks.length > 0 && (
            <section className="space-y-3"><h2 className="text-sm font-medium text-muted-foreground">Recent tasks</h2>{data.recent_tasks.map((task) => <Link key={task.id} href={`/tasks/${task.id}`}><Card className="transition-colors hover:border-primary"><CardContent className="flex items-center justify-between gap-3 py-4"><span className="min-w-0 truncate font-medium">{task.title}</span><ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" /></CardContent></Card></Link>)}</section>
          )}

          {data.recent_tasks.length === 0 && <p className="rounded-lg bg-muted px-4 py-6 text-center text-sm text-muted-foreground">{MOTIVATION.inboxEmpty}</p>}
        </>
      )}
    </div>
  );
}

function ProgressStat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl bg-muted/60 px-4 py-3"><p className="text-xl font-semibold">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>;
}

function StatLink({ href, label, value }: { href: string; label: string; value: number | string }) {
  return <Link href={href}><Card className="h-full transition-colors hover:border-primary"><CardContent className="py-4"><p className="text-2xl font-semibold">{value}</p><p className="text-xs text-muted-foreground">{label}</p></CardContent></Card></Link>;
}

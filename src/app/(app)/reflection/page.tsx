"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { api } from "@/lib/api-client";
import { MILESTONE_COPY, MOTIVATION, type MilestoneKey } from "@/lib/constants";
import type { Milestone } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/app/(app)/tasks/page";

type Reflection = {
  week_start: string;
  timezone: string;
  tasks_started: number;
  tasks_resumed: number;
  small_steps_completed: number;
  tasks_completed: number;
  sessions: number;
  milestones: Milestone[];
};

export default function ReflectionPage() {
  const [data, setData] = useState<Reflection | null>(null);
  const [error, setError] = useState(false);

  async function load() {
    try {
      setError(false);
      setData(await api.get<Reflection>("/api/reflection"));
    } catch {
      setError(true);
    }
  }
  useEffect(() => { void load(); }, []);

  if (error) return <ErrorState onRetry={load} message="Couldn't load your reflection." />;

  return (
    <div className="space-y-8">
      <header className="space-y-1 text-center">
        <Sparkles className="mx-auto h-6 w-6 text-primary" />
        <h1 className="text-2xl font-semibold">Weekly reflection</h1>
        <p className="text-sm text-muted-foreground">{MOTIVATION.reflectionIntro}</p>
      </header>

      {!data ? (
        <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Stat label="Tasks started" value={data.tasks_started} />
            <Stat label="Tasks resumed" value={data.tasks_resumed} />
            <Stat label="Small steps" value={data.small_steps_completed} />
            <Stat label="Tasks completed" value={data.tasks_completed} />
            <Stat label="Focus sessions" value={data.sessions} />
          </div>

          <section className="space-y-3">
            <h2 className="text-sm font-medium text-muted-foreground">Milestones you&apos;ve earned</h2>
            {data.milestones.length === 0 ? (
              <p className="rounded-lg bg-muted px-4 py-6 text-center text-sm text-muted-foreground">Your first milestone will appear after you begin a task.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.milestones.map((milestone) => {
                  const copy = MILESTONE_COPY[milestone.key as MilestoneKey];
                  if (!copy) return null;
                  return <Card key={milestone.id} className="border-primary/20"><CardContent className="py-5"><p className="font-medium">{copy.title}</p><p className="mt-1 text-sm text-muted-foreground">{copy.body}</p><time className="mt-3 block text-xs text-muted-foreground" dateTime={milestone.unlocked_at}>{new Date(milestone.unlocked_at).toLocaleDateString()}</time></CardContent></Card>;
                })}
              </div>
            )}
          </section>
        </>
      )}

      <p className="text-center text-sm text-muted-foreground">Every start counts. No streaks, no pressure — just momentum.</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return <Card><CardContent className="py-6 text-center"><p className="text-3xl font-semibold">{value}</p><p className="mt-1 text-xs text-muted-foreground">{label}</p></CardContent></Card>;
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { api } from "@/lib/api-client";
import type { Task } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, ListSkeleton } from "@/app/(app)/tasks/page";

export default function NeedsDetailsPage() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [error, setError] = useState(false);

  async function load() {
    try {
      setError(false);
      const response = await api.get<{ tasks: Task[] }>("/api/tasks?organization=needs_details");
      setTasks(response.tasks.filter((task) => task.execution_status !== "done"));
    } catch {
      setError(true);
    }
  }

  useEffect(() => { void load(); }, []);

  if (error) return <ErrorState onRetry={load} message="Couldn't load these." />;
  if (!tasks) return <ListSkeleton title="Needs details" />;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Needs details</h1>
        <p className="text-sm text-muted-foreground">
          Clarify when it helps. You can still start any task now.
        </p>
      </header>

      {tasks.length === 0 ? (
        <p className="rounded-lg bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
          Nothing waiting on you.
        </p>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <Card key={task.id}>
              <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <Link href={`/tasks/${task.id}`} className="font-medium hover:underline">{task.title}</Link>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(task.needs_details_fields ?? []).map((field) => (
                      <Badge key={field} variant="secondary">{field.replace(/_/g, " ")}</Badge>
                    ))}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button asChild variant="outline" size="sm"><Link href={`/tasks/${task.id}`}>Add details</Link></Button>
                  <Button asChild size="sm"><Link href={`/focus/${task.id}`}><Play className="h-4 w-4" /> Start for 5 minutes</Link></Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

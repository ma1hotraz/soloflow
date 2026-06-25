"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Play, Loader2, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { dueLabel } from "@/lib/time";
import type { Category, Task } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function TasksPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("open");
  const [state, setState] = useState("all");
  const [categoryId, setCategoryId] = useState("all");
  const [deadline, setDeadline] = useState("all");
  const [personClient, setPersonClient] = useState("");
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  );

  async function load() {
    try {
      setError(false);
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (status !== "open" && status !== "all") params.set("status", status);
      if (state !== "all") params.set("organization", state);
      if (categoryId !== "all") params.set("category_id", categoryId);
      if (deadline !== "all") params.set("deadline", deadline);
      if (personClient.trim()) params.set("person_client", personClient.trim());
      const suffix = params.toString() ? `?${params}` : "";
      const [{ tasks, timezone: userTimezone }, { categories }] = await Promise.all([
        api.get<{ tasks: Task[]; timezone: string }>(`/api/tasks${suffix}`),
        api.get<{ categories: Category[] }>("/api/categories"),
      ]);
      setCategories(categories);
      setTimezone(userTimezone);
      setTasks(
        status === "open"
          ? tasks.filter((t) => t.execution_status !== "done")
          : tasks,
      );
    } catch {
      setError(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function startNow(id: string) {
    setStartingId(id);
    router.push(`/focus/${id}`);
  }

  if (error) {
    return (
      <ErrorState onRetry={load} message="Couldn't load your tasks." />
    );
  }
  if (!tasks) return <ListSkeleton title="Tasks" />;

  const inProgress = tasks.filter((t) => t.execution_status === "in_progress");
  const todo = tasks.filter((t) => t.execution_status === "to_do");
  const done = tasks.filter((t) => t.execution_status === "done");

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold">Tasks</h1>
        <p className="text-sm text-muted-foreground">
          Everything still open. Start any one for five minutes.
        </p>
      </header>

      <section className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search tasks, notes, or what you typed"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") load();
            }}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-5">
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger aria-label="Status filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="to_do">To do</SelectItem>
              <SelectItem value="in_progress">In progress</SelectItem>
              <SelectItem value="done">Done</SelectItem>
            </SelectContent>
          </Select>
          <Select value={state} onValueChange={setState}>
            <SelectTrigger aria-label="Organization filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any state</SelectItem>
              <SelectItem value="organized">Organized</SelectItem>
              <SelectItem value="needs_details">Needs details</SelectItem>
              <SelectItem value="unsorted">Unsorted</SelectItem>
            </SelectContent>
          </Select>
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger aria-label="Category filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any category</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={deadline} onValueChange={setDeadline}>
            <SelectTrigger aria-label="Deadline filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any deadline</SelectItem>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="scheduled">Scheduled</SelectItem>
              <SelectItem value="none">No date</SelectItem>
            </SelectContent>
          </Select>
          <Input
            placeholder="Person/client"
            value={personClient}
            onChange={(e) => setPersonClient(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") load();
            }}
          />
        </div>
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={load}>
            Apply filters
          </Button>
        </div>
      </section>

      {tasks.length === 0 && (
        <p className="rounded-lg bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
          Nothing matched. Clear a filter or unload something new.
        </p>
      )}

      {inProgress.length > 0 && (
        <Section title="In progress">
          {inProgress.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              onStart={startNow}
              starting={startingId === t.id}
              timezone={timezone}
            />
          ))}
        </Section>
      )}

      {todo.length > 0 && (
        <Section title="To do">
          {todo.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              onStart={startNow}
              starting={startingId === t.id}
              timezone={timezone}
            />
          ))}
        </Section>
      )}

      {done.length > 0 && (
        <Section title="Completed">
          {done.map((t) => (
            <TaskRow
              key={t.id}
              task={t}
              onStart={startNow}
              starting={startingId === t.id}
              timezone={timezone}
            />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function TaskRow({
  task,
  onStart,
  starting,
  timezone,
}: {
  task: Task;
  onStart: (id: string) => void;
  starting: boolean;
  timezone: string;
}) {
  const due = dueLabel(task.due_at, timezone);
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-3 py-3">
        <Link href={`/tasks/${task.id}`} className="min-w-0 flex-1">
          <p className="truncate font-medium">{task.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {task.organization_state === "needs_details" && (
              <Badge variant="secondary">Needs details</Badge>
            )}
            {task.organization_state === "unsorted" && (
              <Badge variant="outline">Unsorted — ready to retry</Badge>
            )}
            {due && (
              <span className="text-xs text-muted-foreground">{due}</span>
            )}
          </div>
        </Link>
        {task.execution_status !== "done" ? (
          <Button
            size="sm"
            onClick={() => onStart(task.id)}
            disabled={starting}
          >
            {starting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {task.execution_status === "in_progress" ? "Resume" : `Start ${task.starter_minutes}m`}
          </Button>
        ) : (
          <Badge>Done</Badge>
        )}
      </CardContent>
    </Card>
  );
}

export function ErrorState({
  onRetry,
  message,
}: {
  onRetry: () => void;
  message: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between py-6">
        <p className="text-sm text-muted-foreground">{message}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </CardContent>
    </Card>
  );
}

export function ListSkeleton({ title }: { title: string }) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
    </div>
  );
}

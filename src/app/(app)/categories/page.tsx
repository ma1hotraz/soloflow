"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Lock } from "lucide-react";
import { api } from "@/lib/api-client";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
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
import { ErrorState, ListSkeleton } from "@/app/(app)/tasks/page";

export default function CategoriesPage() {
  const [cats, setCats] = useState<Category[] | null>(null);
  const [error, setError] = useState(false);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);

  async function load() {
    try {
      setError(false);
      const { categories } = await api.get<{ categories: Category[] }>(
        "/api/categories",
      );
      setCats(categories);
    } catch {
      setError(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setAdding(true);
    try {
      await api.post("/api/categories", { name: newName.trim() });
      setNewName("");
      await load();
    } catch {
      toast.error("Couldn't add that category.");
    } finally {
      setAdding(false);
    }
  }

  async function rename(id: string) {
    if (!editName.trim()) return;
    try {
      await api.patch(`/api/categories/${id}`, { name: editName.trim() });
      setEditingId(null);
      await load();
    } catch {
      toast.error("Couldn't rename.");
    }
  }

  async function remove(cat: Category) {
    try {
      await api.delete(`/api/categories/${cat.id}`);
      toast.success("Category removed. Its tasks moved to Inbox.");
      setDeleteTarget(null);
      await load();
    } catch {
      toast.error("Couldn't delete that.");
    }
  }

  if (error) return <ErrorState onRetry={load} message="Couldn't load categories." />;
  if (!cats) return <ListSkeleton title="Categories" />;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Categories</h1>
        <p className="text-sm text-muted-foreground">
          Group tasks however helps. Inbox always stays.
        </p>
      </header>

      <form onSubmit={add} className="flex gap-2">
        <Input
          placeholder="New category"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <Button type="submit" disabled={adding || !newName.trim()}>
          <Plus className="h-4 w-4" /> Add
        </Button>
      </form>

      <div className="space-y-2">
        {cats.map((c) => (
          <Card key={c.id}>
            <CardContent className="flex items-center justify-between gap-3 py-3">
              {editingId === c.id ? (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    rename(c.id);
                  }}
                >
                  <Input
                    autoFocus
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                  <Button type="submit" size="sm">
                    Save
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <span className="flex items-center gap-2 font-medium">
                    {c.is_inbox && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
                    {c.name}
                  </span>
                  {!c.is_inbox && (
                    <div className="flex gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          setEditingId(c.id);
                          setEditName(c.name);
                        }}
                        aria-label="Rename"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setDeleteTarget(c)}
                        aria-label="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Tasks in this category will move to your Inbox. Nothing is lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && remove(deleteTarget)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

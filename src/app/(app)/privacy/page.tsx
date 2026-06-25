"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/app/(app)/tasks/page";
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

export default function PrivacyPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    try {
      setLoadError(false);
      const data = await api.get<{ profile: Profile }>("/api/user");
      setProfile(data.profile);
    } catch {
      setLoadError(true);
    }
  }

  useEffect(() => { void load(); }, []);

  async function exportData() {
    setExporting(true);
    try {
      const response = await fetch("/api/user/export", { credentials: "same-origin" });
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `soloflow-export-${Date.now()}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("Export ready.");
    } catch {
      toast.error("Export failed. Try again?");
    } finally {
      setExporting(false);
    }
  }

  async function toggleConsent(value: boolean) {
    if (!profile) return;
    const previous = profile.shared_model_consent;
    setProfile({ ...profile, shared_model_consent: value });
    try {
      const { profile: updated } = await api.patch<{ profile: Profile }>("/api/user", {
        shared_model_consent: value,
      });
      setProfile(updated);
    } catch {
      setProfile({ ...profile, shared_model_consent: previous });
      toast.error("Couldn't update consent.");
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    try {
      await api.delete("/api/user");
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      router.push("/sign-in");
      router.refresh();
    } catch {
      toast.error("Couldn't delete the account. Try again?");
      setDeleting(false);
    }
  }

  if (loadError) return <ErrorState onRetry={load} message="Couldn't load privacy settings." />;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Data &amp; privacy</h1>
        <p className="text-sm text-muted-foreground">Your words are yours. Take them or remove them anytime.</p>
      </header>

      {!profile ? (
        <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
      ) : (
        <>
          <Card>
            <CardHeader><CardTitle className="text-base">Export your data</CardTitle></CardHeader>
            <CardContent className="flex items-center justify-between gap-4">
              <p className="text-sm text-muted-foreground">Download every user-owned task, event, AI run, session, milestone, profile, category, and preference signal as JSON.</p>
              <Button variant="outline" onClick={exportData} disabled={exporting}><Download className="h-4 w-4" />{exporting ? "Preparing..." : "Export"}</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Shared model improvement</CardTitle></CardHeader>
            <CardContent className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Private task content is never used to train a shared or public model unless you explicitly opt in.</p>
                <p className="mt-1 text-xs text-muted-foreground">SoloFlow currently does not run a shared-training pipeline. This setting records your consent choice for any future use.</p>
              </div>
              <Switch aria-label="Shared model training consent" checked={profile.shared_model_consent} onCheckedChange={toggleConsent} />
            </CardContent>
          </Card>

          <Card className="border-destructive/40">
            <CardHeader><CardTitle className="text-base text-destructive">Delete account</CardTitle></CardHeader>
            <CardContent className="flex items-center justify-between gap-4">
              <p className="text-sm text-muted-foreground">Permanently remove the authentication account and all related data. This cannot be undone.</p>
              <Button variant="destructive" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete</Button>
            </CardContent>
          </Card>
        </>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete everything?</AlertDialogTitle>
            <AlertDialogDescription>This permanently deletes your account, tasks, AI runs, events, sessions, milestones, categories, and preferences. Consider exporting first.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my account</AlertDialogCancel>
            <AlertDialogAction onClick={deleteAccount} disabled={deleting} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{deleting ? "Deleting..." : "Delete forever"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

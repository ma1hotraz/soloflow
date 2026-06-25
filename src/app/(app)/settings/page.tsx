"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/app/(app)/tasks/page";

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      setError(false);
      const data = await api.get<{ profile: Profile; email: string | null }>(
        "/api/user",
      );
      setProfile(data.profile);
      setEmail(data.email);
    } catch {
      setError(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function save() {
    if (!profile) return;
    setSaving(true);
    try {
      await api.patch("/api/user", {
        timezone: profile.timezone,
        business_name: profile.business_name,
        motivation_feedback: profile.motivation_feedback,
      });
      toast.success("Saved.");
    } catch {
      toast.error("Couldn't save settings.");
    } finally {
      setSaving(false);
    }
  }


  async function signOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  if (error) return <ErrorState onRetry={load} message="Couldn't load settings." />;
  if (!profile) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Settings</h1>
        <Skeleton className="h-48" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">{email}</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Profile</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="business">What you call your work</Label>
            <Input
              id="business"
              value={profile.business_name ?? ""}
              onChange={(e) =>
                setProfile({ ...profile, business_name: e.target.value })
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tz">Timezone</Label>
            <Input
              id="tz"
              value={profile.timezone}
              onChange={(e) =>
                setProfile({ ...profile, timezone: e.target.value })
              }
            />
            <p className="text-xs text-muted-foreground">
              Used to read dates like “tomorrow” correctly.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Motivation</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <div className="pr-4">
            <p className="text-sm font-medium">Gentle nudges</p>
            <p className="text-xs text-muted-foreground">
              Quiet encouragement when you start and finish. Never guilt.
            </p>
          </div>
          <Switch
            aria-label="Gentle motivation feedback"
            checked={profile.motivation_feedback}
            onCheckedChange={(v) =>
              setProfile({ ...profile, motivation_feedback: v })
            }
          />
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving..." : "Save changes"}
        </Button>
        <Button variant="outline" onClick={signOut}>Sign out</Button>
      </div>
    </div>
  );
}

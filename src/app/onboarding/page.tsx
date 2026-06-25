"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function OnboardingPage() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState("");
  const [loading, setLoading] = useState(false);
  const timezone =
    Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  async function finish(opts: { skip?: boolean } = {}) {
    setLoading(true);
    try {
      await api.patch("/api/user", {
        timezone,
        business_name: opts.skip ? null : businessName.trim() || null,
        onboarded: true,
      });
      router.push("/dashboard");
      router.refresh();
    } catch {
      toast.error("Could not save. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-2 text-center">
          <p className="text-sm font-medium text-primary">Welcome to SoloFlow</p>
          <CardTitle className="text-2xl">Let&apos;s keep this light</CardTitle>
          <p className="text-sm text-muted-foreground">
            No setup marathon. Just one thing, then you&apos;re in.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="business">
              What do you call your work?{" "}
              <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="business"
              placeholder="e.g. my studio, freelance design"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
            />
          </div>
          <div className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            We detected your timezone as{" "}
            <span className="font-medium text-foreground">{timezone}</span>. You
            can change it later in Settings.
          </div>
          <Button className="w-full" onClick={() => finish()} disabled={loading}>
            {loading ? "Setting up..." : "Start"}
          </Button>
          <Button
            className="w-full"
            variant="ghost"
            onClick={() => finish({ skip: true })}
            disabled={loading}
          >
            Skip for now
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function SettingsPage() {
  const [paper, setPaper] = useState(true);
  const [secretInfo, setSecretInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/auth/me", { credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      if (j.user?.paperTrading !== undefined) setPaper(!!j.user.paperTrading);
    })();
  }, []);

  async function savePaper(next: boolean) {
    setLoading(true);
    await fetch("/api/users/me", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paperTrading: next }),
    });
    setPaper(next);
    setLoading(false);
  }

  async function rotateWebhookSecret() {
    setLoading(true);
    const res = await fetch("/api/users/webhook-secret", {
      method: "POST",
      credentials: "same-origin",
    });
    const j = await res.json().catch(() => ({}));
    setLoading(false);
    if (res.ok && j.secret) {
      setSecretInfo(`Your new webhook secret (save it): ${j.secret}`);
    }
  }

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-muted-foreground">Paper trading, webhook secret for TradingView alerts, broker keys via API.</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Paper trading</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          <span className="text-sm">{paper ? "Paper mode ON" : "Live routing enabled"}</span>
          <Button type="button" variant="outline" disabled={loading} onClick={() => void savePaper(!paper)}>
            Toggle
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">TradingView webhook</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            POST /api/webhooks/tradingview with JSON{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">
              userId, secret, strategyId?, symbol?, action?
            </code>
          </p>
          <Button type="button" disabled={loading} onClick={() => void rotateWebhookSecret()}>
            Generate new secret
          </Button>
          {secretInfo ? <p className="break-all text-sm font-medium text-primary">{secretInfo}</p> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Delta API keys</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Stored encrypted (AES-256-GCM). Use{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">POST /api/api-keys</code> with label + apiKey + apiSecret.
        </CardContent>
      </Card>
    </div>
  );
}

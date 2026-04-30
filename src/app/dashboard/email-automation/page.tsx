"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Pause, Play, RotateCcw, Trash2 } from "lucide-react";
import { ToastContainer, toast } from "react-toastify";

type StrategyRow = { id: string; name: string; definition?: { symbol?: string } };

type AlertSettings = {
  enabled: boolean;
  senderName: string;
  senderEmail: string;
  recipientEmails: string[];
  alertOnOpen: boolean;
  alertOnClose: boolean;
  hasCredentials: boolean;
  clientIdLastFour?: string;
};

type EmailConfig = {
  id: string;
  name: string;
  strategyId: string;
  strategyName: string;
  symbols: string[];
  recipientEmails: string[];
  alertOnOpen: boolean;
  alertOnClose: boolean;
  enabled: boolean;
  updatedAt?: string;
};

const SYMBOL_OPTIONS = ["BTCUSD", "SOLUSD", "HUSD"] as const;

function recipientsToText(recipients: string[]): string {
  return recipients.join(", ");
}

function textToRecipients(raw: string): string[] {
  const normalized = raw.replace(/mailto:/gi, " ");
  const matches = normalized.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? [];
  return Array.from(new Set(matches.map((email) => email.trim().toLowerCase())));
}

export default function EmailAutomationPage() {
  const [strategies, setStrategies] = useState<StrategyRow[]>([]);
  const [configs, setConfigs] = useState<EmailConfig[]>([]);
  const [alertSettings, setAlertSettings] = useState<AlertSettings>({
    enabled: false,
    senderName: "Arshionix Trading",
    senderEmail: "",
    recipientEmails: [],
    alertOnOpen: true,
    alertOnClose: true,
    hasCredentials: false,
  });
  const [name, setName] = useState("Momentum alerts");
  const [strategyId, setStrategyId] = useState("");
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>(["BTCUSD"]);
  const [enabled, setEnabled] = useState(true);
  const [alertOnOpen, setAlertOnOpen] = useState(true);
  const [alertOnClose, setAlertOnClose] = useState(true);
  const [recipientText, setRecipientText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedStrategy = useMemo(
    () => strategies.find((strategy) => strategy.id === strategyId) ?? null,
    [strategies, strategyId]
  );

  function toggleSymbol(symbol: string, checked: boolean) {
    setSelectedSymbols((current) => {
      if (checked) return current.includes(symbol) ? current : [...current, symbol];
      const next = current.filter((item) => item !== symbol);
      return next.length ? next : [symbol];
    });
  }

  async function loadPage() {
    const [strategiesRes, settingsRes, configsRes] = await Promise.all([
      fetch("/api/strategies", { credentials: "same-origin" }),
      fetch("/api/alerts/trade-settings", { credentials: "same-origin" }),
      fetch("/api/email-automation-configs", { credentials: "same-origin" }),
    ]);

    const strategiesJson = await strategiesRes.json().catch(() => ({}));
    const loadedStrategies = (strategiesJson.strategies ?? []) as StrategyRow[];
    setStrategies(loadedStrategies);
    setStrategyId((current) => current || loadedStrategies[0]?.id || "");

    const settingsJson = await settingsRes.json().catch(() => ({}));
    if (settingsJson.settings) {
      const settings = settingsJson.settings as AlertSettings;
      setAlertSettings(settings);
      setRecipientText(recipientsToText(settings.recipientEmails ?? []));
      setAlertOnOpen(settings.alertOnOpen);
      setAlertOnClose(settings.alertOnClose);
    }

    const configsJson = await configsRes.json().catch(() => ({}));
    setConfigs((configsJson.configs ?? []) as EmailConfig[]);
  }

  useEffect(() => {
    void loadPage().catch((err) => setError(err instanceof Error ? err.message : "Failed to load email automation"));
  }, []);

  async function saveSettings() {
    setBusy("settings");
    setError(null);
    try {
      const res = await fetch("/api/alerts/trade-settings", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...alertSettings,
          alertOnOpen,
          alertOnClose,
          recipientEmails: textToRecipients(recipientText),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Save settings failed");
      setAlertSettings(json.settings as AlertSettings);
      toast.success("Resend settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save settings failed");
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    setBusy("test");
    setError(null);
    try {
      const recipients = textToRecipients(recipientText);
      const res = await fetch("/api/alerts/trade-settings/test", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientEmail: recipients[0],
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Send test failed");
      toast.success("Test email sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Send test failed");
    } finally {
      setBusy(null);
    }
  }

  async function saveEmailAutomationConfig() {
    if (!strategyId) {
      setError("Select strategy first.");
      return;
    }
    setBusy("config");
    setError(null);
    try {
      const res = await fetch("/api/email-automation-configs", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          strategyId,
          symbols: selectedSymbols,
          recipientEmails: textToRecipients(recipientText),
          alertOnOpen,
          alertOnClose,
          enabled,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Save config failed");
      toast.success("Email automation config saved.");
      await loadPage();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save config failed");
    } finally {
      setBusy(null);
    }
  }

  async function updateConfigStatus(configId: string, enabledValue: boolean, actionLabel: string) {
    setBusy(`config-status:${configId}`);
    setError(null);
    try {
      const res = await fetch(`/api/email-automation-configs/${encodeURIComponent(configId)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: enabledValue }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `${actionLabel} failed`);
      toast.success(`${actionLabel} successful.`);
      await loadPage();
    } catch (err) {
      setError(err instanceof Error ? err.message : `${actionLabel} failed`);
    } finally {
      setBusy(null);
    }
  }

  async function deleteConfig(configId: string, configName: string) {
    const confirmed = window.confirm(`Delete configuration "${configName}"?`);
    if (!confirmed) return;
    setBusy(`config-delete:${configId}`);
    setError(null);
    try {
      const res = await fetch(`/api/email-automation-configs/${encodeURIComponent(configId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Delete failed");
      toast.success("Configuration deleted.");
      await loadPage();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-6">
      <ToastContainer position="top-right" autoClose={2800} newestOnTop closeOnClick pauseOnFocusLoss={false} />
      <div>
        <h1 className="text-2xl font-semibold">Email Automation</h1>
        <p className="text-muted-foreground">
          Configure Resend once, then save multiple named strategy email automations with different settings.
        </p>
      </div>

      {error ? <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600">{error}</p> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Resend settings</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={alertSettings.enabled}
                onChange={(e) => setAlertSettings((prev) => ({ ...prev, enabled: e.target.checked }))}
              />
              Enable trade alert emails
            </label>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="grid gap-1">
                Sender name
                <input
                  value={alertSettings.senderName}
                  onChange={(e) => setAlertSettings((prev) => ({ ...prev, senderName: e.target.value }))}
                  className="rounded-md border border-input bg-background px-3 py-2"
                />
              </label>
              <label className="grid gap-1">
                Sender email
                <input
                  value={alertSettings.senderEmail}
                  onChange={(e) => setAlertSettings((prev) => ({ ...prev, senderEmail: e.target.value }))}
                  className="rounded-md border border-input bg-background px-3 py-2"
                />
              </label>
            </div>
            <label className="grid gap-1">
              Recipients
              <textarea
                value={recipientText}
                onChange={(e) => setRecipientText(e.target.value)}
                placeholder="one@example.com, two@example.com"
                className="min-h-20 rounded-md border border-input bg-background px-3 py-2"
              />
            </label>
            <div className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              {alertSettings.hasCredentials
                ? "Resend key detected in server env. Test emails can be sent."
                : "Set RESEND_API_KEY in .env.local (server), optionally RESEND_FROM_EMAIL."}
            </div>
            <div className="flex flex-wrap gap-3">
              <Button type="button" onClick={() => void saveSettings()} disabled={busy === "settings"}>
                {busy === "settings" ? "Saving…" : "Save settings"}
              </Button>
              <Button type="button" variant="outline" onClick={() => void sendTest()} disabled={busy === "test" || !alertSettings.hasCredentials}>
                {busy === "test" ? "Sending…" : "Send test"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Save strategy email automation</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            <label className="grid gap-1">
              Configuration name
              <input value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border border-input bg-background px-3 py-2" />
            </label>
            <label className="grid gap-1">
              Strategy
              <select
                value={strategyId}
                onChange={(e) => setStrategyId(e.target.value)}
                className="rounded-md border border-input bg-background px-3 py-2"
              >
                <option value="">Select strategy</option>
                {strategies.map((strategy) => (
                  <option key={strategy.id} value={strategy.id}>
                    {strategy.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-1">
              Symbols
              <div className="flex flex-wrap gap-2 rounded-md border border-input bg-background p-2">
                {SYMBOL_OPTIONS.map((symbol) => (
                  <label key={symbol} className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs">
                    <input
                      type="checkbox"
                      checked={selectedSymbols.includes(symbol)}
                      onChange={(e) => toggleSymbol(symbol, e.target.checked)}
                    />
                    {symbol}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
                Enabled
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={alertOnOpen} onChange={(e) => setAlertOnOpen(e.target.checked)} />
                Alert on open
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={alertOnClose} onChange={(e) => setAlertOnClose(e.target.checked)} />
                Alert on close
              </label>
            </div>
            <Button type="button" onClick={() => void saveEmailAutomationConfig()} disabled={busy === "config" || !strategyId}>
              {busy === "config" ? "Saving…" : "Save email automation config"}
            </Button>
            {selectedStrategy ? (
              <p className="text-xs text-muted-foreground">Selected strategy: {selectedStrategy.name}</p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">3. Configured strategy email automations</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 pr-4">Name</th>
                <th className="pr-4">Strategy</th>
                <th className="pr-4">Symbols</th>
                <th className="pr-4">Recipients</th>
                <th className="pr-4">Triggers</th>
                <th className="pr-4">Status</th>
                <th className="pr-4">Actions</th>
              </tr>
            </thead>
            <tbody>
              {configs.map((config) => (
                <tr key={config.id} className="border-b border-border/60">
                  <td className="py-2 pr-4 font-medium">{config.name}</td>
                  <td className="pr-4">{config.strategyName}</td>
                  <td className="pr-4">{config.symbols.join(", ")}</td>
                  <td className="pr-4">{config.recipientEmails.length ? config.recipientEmails.join(", ") : "-"}</td>
                  <td className="pr-4">
                    {[config.alertOnOpen ? "Open" : null, config.alertOnClose ? "Close" : null].filter(Boolean).join(", ") || "-"}
                  </td>
                  <td className="pr-4">{config.enabled ? "Enabled" : "Disabled"}</td>
                  <td className="pr-4">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void updateConfigStatus(config.id, true, "Start")}
                        disabled={busy === `config-status:${config.id}` || config.enabled}
                      >
                        <Play className="mr-1 h-3.5 w-3.5" />
                        Start
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void updateConfigStatus(config.id, false, "Pause")}
                        disabled={busy === `config-status:${config.id}` || !config.enabled}
                      >
                        <Pause className="mr-1 h-3.5 w-3.5" />
                        Pause
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void updateConfigStatus(config.id, true, "Resume")}
                        disabled={busy === `config-status:${config.id}` || config.enabled}
                      >
                        <RotateCcw className="mr-1 h-3.5 w-3.5" />
                        Resume
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void deleteConfig(config.id, config.name)}
                        disabled={busy === `config-delete:${config.id}`}
                        className="border-red-200 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="mr-1 h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!configs.length ? (
            <p className="py-4 text-muted-foreground">
              No email automation config yet. Save Resend settings, select a strategy, and create your first config.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

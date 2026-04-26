"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ModuleMeta = { id: string; label: string; description?: string };
type SourceKind = "json" | "pine" | "typescript";

const rulesDefinition = {
  symbol: "BTCUSDT",
  timeframe: "1h",
  side: "long" as const,
  engine: "rules" as const,
  entry: { type: "rsi_cross" as const, rsiPeriod: 14, rsiThreshold: 30 },
  risk: { stopLossPct: 0.02, takeProfitPct: 0.04, riskRewardMin: 1.5 },
};

const liqGrabLongDefinition = {
  symbol: "BTCUSDT",
  timeframe: "5m",
  side: "long" as const,
  engine: "module" as const,
  moduleId: "liq_grab_long_simple",
  risk: {
    stopLossPct: 0.01,
    takeProfitPct: 0.03,
    riskRewardMin: 3,
  },
  filters: {
    minVolume: 0,
  },
};

function moduleDefinition(moduleId: string) {
  return {
    symbol: "BTCUSDT",
    timeframe: "1h",
    side: "long" as const,
    engine: "module" as const,
    moduleId,
    risk: { stopLossPct: 0.02, takeProfitPct: 0.04, riskRewardMin: 1.5 },
  };
}

const defaultJsonStrategy = JSON.stringify(liqGrabLongDefinition, null, 2);

const pineTemplate = `//@version=5
strategy("My uploaded strategy", overlay=true)

fast = ta.ema(close, 20)
slow = ta.ema(close, 50)

if ta.crossover(fast, slow)
    strategy.entry("Long", strategy.long)
`;

const typescriptTemplate = `export const strategy = {
  id: "my_uploaded_strategy",
  label: "My Uploaded Strategy",
  inputs: {
    fastLength: 20,
    slowLength: 50
  },
  onBar(ctx) {
    // Draft only: uploaded TypeScript needs sandbox validation before live execution.
    return null;
  }
};`;

function templateFor(kind: SourceKind) {
  if (kind === "pine") return pineTemplate;
  if (kind === "typescript") return typescriptTemplate;
  return defaultJsonStrategy;
}

export default function NewStrategyPage() {
  const router = useRouter();
  const [name, setName] = useState("Liq grab long (simple)");
  const [description, setDescription] = useState(
    "Previous candle red, current candle green, current low sweeps prior low."
  );
  const [sourceKind, setSourceKind] = useState<SourceKind>("json");
  const [moduleId, setModuleId] = useState("rsi_oversold_long");
  const [modules, setModules] = useState<ModuleMeta[]>([]);
  const [code, setCode] = useState(defaultJsonStrategy);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/strategies/modules", { credentials: "same-origin" });
      const j = await res.json().catch(() => ({}));
      const list = j.modules as ModuleMeta[] | undefined;
      if (list?.length) {
        setModules(list);
        setModuleId(list[0].id);
      }
    })();
  }, []);

  function changeKind(kind: SourceKind) {
    setSourceKind(kind);
    setCode(templateFor(kind));
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    let definition: unknown = rulesDefinition;
    const validationErrors: string[] = [];
    const isExecutable = sourceKind === "json";

    if (sourceKind === "json") {
      try {
        definition = JSON.parse(code);
      } catch {
        setLoading(false);
        setError("JSON strategy config is invalid.");
        return;
      }
    } else if (moduleId) {
      validationErrors.push(
        "Uploaded Pine/TypeScript is stored as source and needs translation or sandbox validation before execution."
      );
      definition = moduleDefinition(moduleId);
    }

    const res = await fetch("/api/strategies", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        description,
        definition,
        source: {
          kind: sourceKind,
          code,
          status: isExecutable ? "executable" : "needs_review",
          version: 1,
          validationErrors,
        },
        pineScript: sourceKind === "pine" ? code : undefined,
        isActive: isExecutable,
      }),
    });
    setLoading(false);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(j.error ?? "Save failed");
      return;
    }
    router.push("/dashboard/strategies");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Card>
        <CardHeader>
          <CardTitle>Strategy Studio</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={submit}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <fieldset className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <legend className="px-1 text-sm font-medium text-foreground">Upload type</legend>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="sourceKind"
                  checked={sourceKind === "json"}
                  onChange={() => changeKind("json")}
                  className="accent-primary"
                />
                Executable JSON strategy config
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="sourceKind"
                  checked={sourceKind === "pine"}
                  onChange={() => changeKind("pine")}
                  className="accent-primary"
                />
                Pine Script reference upload
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="sourceKind"
                  checked={sourceKind === "typescript"}
                  onChange={() => changeKind("typescript")}
                  className="accent-primary"
                />
                TypeScript strategy draft
              </label>
            </fieldset>

            {sourceKind === "json" ? (
              <p className="text-xs text-muted-foreground">
                JSON configs run immediately in backtests/live sessions through the existing rules/module engine.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                <Label htmlFor="module">Temporary executable module</Label>
                <select
                  id="module"
                  value={moduleId}
                  onChange={(e) => setModuleId(e.target.value)}
                  className="rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                {modules.find((m) => m.id === moduleId)?.description ? (
                  <p className="text-xs text-muted-foreground">
                    {modules.find((m) => m.id === moduleId)?.description}
                  </p>
                ) : null}
                <p className="text-xs text-amber-400">
                  Pine/TypeScript uploads are saved for review/translation first. They are not executed as arbitrary code yet.
                </p>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label htmlFor="code">Strategy code</Label>
              <textarea
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                rows={18}
                spellCheck={false}
                className="min-h-72 rounded-md border border-input bg-background px-3 py-2 font-mono text-xs outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {error ? <p className="text-sm text-red-400">{error}</p> : null}
            <Button type="submit" disabled={loading || (sourceKind !== "json" && modules.length === 0)}>
              {loading ? "Saving…" : "Save strategy"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

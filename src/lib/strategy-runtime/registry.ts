import type { StrategyModuleFn } from "@/lib/strategy-runtime/context";

export type StrategyModuleMeta = {
  id: string;
  label: string;
  description?: string;
  inputs?: StrategyModuleInput[];
};

export type StrategyModuleInput = {
  key: string;
  label: string;
  type: "number" | "boolean" | "text";
  defaultValue: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  group?: string;
  help?: string;
};

type Entry = { meta: StrategyModuleMeta; evaluate: StrategyModuleFn };

const modules = new Map<string, Entry>();

/** Register a first-party strategy module (TypeScript). User-uploaded scripts are not executed here. */
export function registerStrategyModule(meta: StrategyModuleMeta, evaluate: StrategyModuleFn): void {
  modules.set(meta.id, { meta, evaluate });
}

export function getStrategyModule(id: string): StrategyModuleFn | undefined {
  return modules.get(id)?.evaluate;
}

export function listStrategyModules(): StrategyModuleMeta[] {
  return Array.from(modules.values()).map((e) => e.meta);
}

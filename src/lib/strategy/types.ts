import type { z } from "zod";
import type { strategyDefinitionDto } from "@/lib/dto/strategy.dto";

export type StrategyDefinition = z.infer<typeof strategyDefinitionDto>;

import type { AnyBlockDef } from "#app/blockBase";
import type { Scope } from "#app/catalogTypes";
import type { AppBlockClient } from "#client/clientTypes";

export type { EffectScopedClient } from "#client/clientTypes";

export type EffectBlockClient<Blocks extends AnyBlockDef> = AppBlockClient<Scope, Blocks, "effect">;

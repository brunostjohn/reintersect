import type { AppBlockClient } from "#client/clientTypes";
import type { AnyBlockDef } from "./blockBase";
import type { Scope } from "./catalogTypes";

export type { BlockNotInApp, RequiresScope, ScopedClient } from "#client/clientTypes";
export type {
  AppReplyInput,
  BlockInsertInput,
  BlockTarget,
  NotificationInput,
  ReferenceTarget,
} from "#client/inputTypes";

export type BlockClient<Blocks extends AnyBlockDef> = AppBlockClient<Scope, Blocks, "promise">;

import type { ComposioSession } from "@reintersect/effect/services";
import { Context } from "effect";

export interface DualComposioSessions {
  readonly personal: ComposioSession;
  readonly workspace: ComposioSession;
}

export class AgentComposioSessions extends Context.Tag(
  "@reintersect/background-jobs/AgentComposioSessions",
)<AgentComposioSessions, DualComposioSessions>() {}

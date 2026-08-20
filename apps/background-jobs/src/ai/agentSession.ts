import type { ComposioSession } from "@reintersect/effect/services";
import { Context } from "effect";

export class AgentComposioSession extends Context.Tag(
  "@reintersect/background-jobs/AgentComposioSession",
)<AgentComposioSession, ComposioSession>() {}

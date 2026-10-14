import type { MessageSource } from "@reintersect/chat-structuring/contract";
import { MessageSourceSchema } from "@reintersect/chat-structuring/contract";
import { Config, Effect, HashSet } from "effect";

const DEFAULT_SOURCES: ReadonlyArray<MessageSource> = ["native", "discord", "slack"];

export const structuringSettings = Config.all({
  primary: Config.literal(
    "frontier",
    "cascade",
  )("AI_STRUCTURING_PLACEMENT_PRIMARY").pipe(Config.withDefault("frontier")),
  shadow: Config.literal(
    "cascade",
    "frontier",
    "none",
  )("AI_STRUCTURING_PLACEMENT_SHADOW").pipe(Config.withDefault("cascade")),
  visibility: Config.literal(
    "shadow",
    "visible",
  )("STRUCTURING_VISIBILITY").pipe(Config.withDefault("visible")),
  statusGate: Config.boolean("AI_STRUCTURING_STATUS_GATE").pipe(Config.withDefault(true)),
  sources: Config.array(
    Config.literal(...MessageSourceSchema.literals)(),
    "STRUCTURING_SOURCES_ALLOWED",
  ).pipe(
    Config.withDefault(DEFAULT_SOURCES),
    Config.map((sources) => HashSet.fromIterable(sources)),
  ),
}).pipe(Effect.orDie);

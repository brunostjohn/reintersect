import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import { Config, Duration, Effect } from "effect";

export const PROACTIVE_MODES = ["would_speak", "speak"] as const;

export type ProactiveMode = (typeof PROACTIVE_MODES)[number];

export const PROACTIVE_DAILY_CAP = 3;

export const PROACTIVE_DAY = Duration.days(1);

export const PROACTIVE_SPACING = Duration.hours(1);

export const PROACTIVE_CASE_COOLDOWN = Duration.days(7);

export const PROACTIVE_ANSWERABLE_AFTER = Duration.hours(2);

export const PROACTIVE_STUCK_AFTER = Duration.days(2);

export const PROACTIVE_STUCK_IDLE = Duration.days(1);

export const SAME_TOPIC_LIVE_WINDOW = Duration.days(3);

export const SAME_TOPIC_MIN_CONFIDENCE = 0.8;

export const SAME_TOPIC_SEARCH_LIMIT = 5;

export const ANSWERABLE_MEMORY_LIMIT = 8;

export const ANSWERABLE_DECISION_LIMIT = 5;

export const REOPENS_DECISION_LIMIT = 5;

export const PROACTIVE_LOCK_PREFIX = "circle-chat:proactive:";

export const STUCK_RULE_VERSION = "2026-10-10.2";

export const proactiveModeKey = (proactiveCase: ProactiveCase) =>
  `STRUCTURING_PROACTIVE_${proactiveCase.toUpperCase()}_MODE`;

export const proactiveMode = (proactiveCase: ProactiveCase) =>
  Config.literal(...PROACTIVE_MODES)(proactiveModeKey(proactiveCase)).pipe(
    Config.withDefault("would_speak"),
    Effect.orDie,
  );

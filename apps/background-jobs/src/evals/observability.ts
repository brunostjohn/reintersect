import type { AiObservability } from "@reintersect/effect/services";
import { createId } from "@paralleldrive/cuid2";
import { currentAiTrace, withAiTrace } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export const withEvalCaseTrace =
  (fixture: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(
      currentAiTrace,
      (ambient): Effect.Effect<A, E, R | AiObservability> =>
        Option.match(ambient, {
          onNone: () => effect,
          onSome: (base) =>
            effect.pipe(
              withAiTrace({
                name: "eval_case",
                traceId: createId(),
                distinctId: base.distinctId,
                groups: base.groups,
                sessionId: base.sessionId,
                replaySessionId: base.replaySessionId,
                source: base.source,
                enabled: base.enabled,
                properties: { ...base.properties, fixture },
              }),
            ),
        }),
    );

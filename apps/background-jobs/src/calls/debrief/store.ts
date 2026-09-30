import type { CallDebrief } from "@reintersect/calls";
import { CALL_DEBRIEF_PROMPT_VERSION } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

export interface StoreCallDebriefOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly summaryAt: Date | null;
  readonly debrief: Option.Option<CallDebrief>;
  readonly model: string | null;
}

const sameInstant = (left: Date | null, right: Date | null) =>
  (left?.getTime() ?? null) === (right?.getTime() ?? null);

export const storeCallDebrief = Effect.fn("call.debrief.store")(function* ({
  callId,
  organizationId,
  teamId,
  summaryAt,
  debrief,
  model,
}: StoreCallDebriefOptions) {
  const db = yield* PrismaService;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const current = yield* db.call.findUnique({
        where: { id: callId },
        select: { summaryAt: true },
      });

      if (current === null || !sameInstant(current.summaryAt, summaryAt)) {
        return "superseded" as const;
      }

      return yield* Option.match(debrief, {
        onNone: () =>
          db.callDebrief.deleteMany({ where: { callId } }).pipe(Effect.as("cleared" as const)),
        onSome: (value) =>
          db.callDebrief
            .upsert({
              where: { callId },
              create: {
                callId,
                organizationId,
                teamId,
                debrief: value,
                promptVersion: CALL_DEBRIEF_PROMPT_VERSION,
                model,
              },
              update: { debrief: value, promptVersion: CALL_DEBRIEF_PROMPT_VERSION, model },
            })
            .pipe(Effect.as("written" as const)),
      });
    }),
  );
});

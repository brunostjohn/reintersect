import type { SmalltalkResult } from "./run.ts";
import { Clock, Effect, Option } from "effect";
import { SmalltalkStart } from "./load.ts";
import { extractSmalltalkWindow, runLockedSmalltalk } from "./run.ts";

const BEGINNING = new Date(0);

export interface ExtractUnfiledHistoryOptions {
  readonly teamId: string;
  readonly after: Option.Option<string>;
  readonly through: Option.Option<string>;
  readonly createdThrough: Date;
}

export const extractUnfiledHistory = Effect.fn("circleChat.smalltalk.history")(function* ({
  teamId,
  after,
  through,
  createdThrough,
}: ExtractUnfiledHistoryOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  return yield* runLockedSmalltalk({
    teamId,
    run: (circle) =>
      extractSmalltalkWindow({
        circle,
        nowMs,
        start: Option.match(after, {
          onNone: () => SmalltalkStart.Since({ at: BEGINNING }),
          onSome: (entryId) => SmalltalkStart.After({ entryId }),
        }),
        through,
        createdThrough: Option.some(createdThrough),
        trigger: "backfill",
        advance: () => Effect.void,
      }).pipe(Effect.map((extracted): SmalltalkResult => ({ _tag: "Extracted", ...extracted }))),
  });
});

import type { MemoryScopeKind } from "@reintersect/agent-memory";
import type { RedisError } from "@reintersect/effect/errors";
import type {
  AgentMemoryExtractionTrigger,
  RedisClientService,
} from "@reintersect/effect/services";
import type { CircleScope, CircleSkipReason } from "#circleChat/types";
import { Array, Clock, Duration, Effect, Either, Option } from "effect";
import { withAiPrivacyWhen } from "#ai/discordPrivacy";
import { structuringCtx } from "#circleChat/place/actor";
import { openCircle } from "#circleChat/place/circle";
import { withMemoryExtractionLock } from "#memory/extractionLock";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { runMemoryExtraction } from "#memory/runExtraction";
import { connectedCirclePeerId } from "#services/connectedCircles";
import {
  advanceSmalltalkCursor,
  clearSmalltalkRewind,
  readSmalltalkCursor,
  readSmalltalkRewind,
} from "./cursor.ts";
import { loadSmalltalkWindow, SMALLTALK_LOOKBACK, SmalltalkStart } from "./load.ts";
import { buildSmalltalkMemorySource } from "./source.ts";
import { EXTRACT_SMALLTALK_MEMORY_JOB } from "./window.ts";

export const SMALLTALK_SCOPE_KINDS: ReadonlyArray<MemoryScopeKind> = ["circle"];

export type SmalltalkSkipReason = CircleSkipReason | "memory_off" | "busy";

export interface SmalltalkExtracted {
  readonly added: number;
  readonly messages: number;
  readonly more: boolean;
  readonly throughEntryId: Option.Option<string>;
}

export type SmalltalkResult =
  | { readonly _tag: "Skipped"; readonly reason: SmalltalkSkipReason }
  | ({ readonly _tag: "Extracted" } & SmalltalkExtracted);

const skipped = (reason: SmalltalkSkipReason): SmalltalkResult => ({ _tag: "Skipped", reason });

export interface ExtractSmalltalkWindowOptions {
  readonly circle: CircleScope;
  readonly nowMs: number;
  readonly start: SmalltalkStart;
  readonly through: Option.Option<string>;
  readonly createdThrough: Option.Option<Date>;
  readonly trigger: AgentMemoryExtractionTrigger;
  readonly advance: (entryId: string) => Effect.Effect<void, RedisError, RedisClientService>;
}

export const extractSmalltalkWindow = Effect.fn("circleChat.smalltalk.extract")(function* ({
  circle,
  nowMs,
  start,
  through,
  createdThrough,
  trigger,
  advance,
}: ExtractSmalltalkWindowOptions) {
  const connected = yield* connectedCirclePeerId(circle.teamId);
  const window = yield* loadSmalltalkWindow({
    teamId: circle.teamId,
    start,
    through,
    createdThrough,
    nowMs,
    connected: Option.isSome(connected),
  });
  const advanceTo = (entry: Option.Option<string>) =>
    Effect.transposeMapOption(entry, advance).pipe(Effect.asVoid);

  if (!Array.isNonEmptyReadonlyArray(window.messages)) {
    yield* advanceTo(window.walkedThrough);

    return {
      added: 0,
      messages: 0,
      more: window.more,
      throughEntryId: window.walkedThrough,
    } satisfies SmalltalkExtracted;
  }

  const built = yield* buildSmalltalkMemorySource({
    circle,
    messages: window.messages,
    currentDate: new Date(nowMs).toISOString().slice(0, 10),
  });
  const throughEntryId = built.truncated ? built.throughEntryId : window.walkedThrough;
  const firstEntryId = Array.headNonEmpty(window.messages).entryId;
  const owner = yield* structuringCtx({
    circle,
    targets: Array.map(window.messages, ({ structuring }) => structuring),
  }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("StructuringActorMissingError", () => Effect.succeedNone),
  );
  const extracted = yield* runMemoryExtraction({
    advanceCursor: advanceTo(throughEntryId),
    analytics: {
      codingConversation: false,
      insertId: `memory-extracted-smalltalk-${circle.teamId}-${firstEntryId}-${Option.getOrElse(throughEntryId, () => "start")}`,
      sourceKind: "reply",
      toolEvidenceChars: 0,
      toolEvidenceParts: 0,
      trigger,
      windowTruncated: built.truncated,
    },
    now: new Date(nowMs),
    organizationId: circle.organizationId,
    owner,
    scopeKinds: SMALLTALK_SCOPE_KINDS,
    source: built.source,
  }).pipe(withAiPrivacyWhen(window.privacy));

  return {
    added: extracted.added,
    messages: window.messages.length,
    more: built.truncated || window.more,
    throughEntryId,
  } satisfies SmalltalkExtracted;
});

export interface RunLockedSmalltalkOptions<E, R> {
  readonly teamId: string;
  readonly run: (circle: CircleScope) => Effect.Effect<SmalltalkResult, E, R>;
}

export const runLockedSmalltalk = Effect.fn("circleChat.smalltalk.locked")(function* <E, R>({
  teamId,
  run,
}: RunLockedSmalltalkOptions<E, R>) {
  const opened = yield* openCircle(teamId, { work: "local" });

  if (Either.isLeft(opened)) return skipped(opened.left);

  const circle = opened.right;
  const enabled = yield* memoryEnabled({ organizationId: circle.organizationId });

  if (!enabled) {
    yield* logMemoryOff({
      job: EXTRACT_SMALLTALK_MEMORY_JOB,
      organizationId: circle.organizationId,
    });

    return skipped("memory_off");
  }

  return yield* withMemoryExtractionLock({
    key: `${EXTRACT_SMALLTALK_MEMORY_JOB}:${teamId}`,
    onBusy: Effect.succeed(skipped("busy")),
    run: run(circle),
  });
});

const liveStart = (cursor: Option.Option<string>, nowMs: number) =>
  Option.match(cursor, {
    onNone: () =>
      SmalltalkStart.Since({ at: new Date(nowMs - Duration.toMillis(SMALLTALK_LOOKBACK)) }),
    onSome: (entryId) => SmalltalkStart.After({ entryId }),
  });

interface ExtractLiveWindowOptions {
  readonly circle: CircleScope;
  readonly nowMs: number;
}

const extractLiveWindow = Effect.fn("circleChat.smalltalk.live")(function* ({
  circle,
  nowMs,
}: ExtractLiveWindowOptions) {
  const { teamId } = circle;
  const cursor = yield* readSmalltalkCursor(teamId);
  const rewind = yield* readSmalltalkRewind(teamId);

  const rewound = yield* Effect.transposeMapOption(rewind, (entryId) =>
    Effect.if(
      Option.exists(cursor, (at) => entryId <= at),
      {
        onTrue: () =>
          extractSmalltalkWindow({
            circle,
            nowMs,
            start: SmalltalkStart.From({ entryId }),
            through: cursor,
            createdThrough: Option.none(),
            trigger: "smalltalk",
            advance: () => Effect.void,
          }).pipe(Effect.map(({ added }) => added)),
        onFalse: () => Effect.succeed(0),
      },
    ).pipe(Effect.tap(() => clearSmalltalkRewind({ teamId, entryId }))),
  );
  const extracted = yield* extractSmalltalkWindow({
    circle,
    nowMs,
    start: liveStart(cursor, nowMs),
    through: Option.none(),
    createdThrough: Option.none(),
    trigger: "smalltalk",
    advance: (entryId) => advanceSmalltalkCursor({ teamId, entryId }),
  });

  return {
    _tag: "Extracted",
    ...extracted,
    added: extracted.added + Option.getOrElse(rewound, () => 0),
  } satisfies SmalltalkResult;
});

export const runSmalltalkMemory = Effect.fn("circleChat.smalltalk.run")(function* (teamId: string) {
  const nowMs = yield* Clock.currentTimeMillis;

  return yield* runLockedSmalltalk({
    teamId,
    run: (circle) => extractLiveWindow({ circle, nowMs }),
  });
});

export interface SkipSmalltalkWindowOptions {
  readonly teamId: string;
}

export const skipSmalltalkWindow = Effect.fn("circleChat.smalltalk.skip")(function* ({
  teamId,
}: SkipSmalltalkWindowOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const cursor = yield* readSmalltalkCursor(teamId);
  const rewind = yield* readSmalltalkRewind(teamId);
  const window = yield* loadSmalltalkWindow({
    teamId,
    start: liveStart(cursor, nowMs),
    through: Option.none(),
    createdThrough: Option.none(),
    nowMs,
    connected: true,
  });

  yield* Effect.transposeMapOption(rewind, (entryId) => clearSmalltalkRewind({ teamId, entryId }));
  yield* Effect.transposeMapOption(window.walkedThrough, (entryId) =>
    advanceSmalltalkCursor({ teamId, entryId }),
  );
});

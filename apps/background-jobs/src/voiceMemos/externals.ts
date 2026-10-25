import type { VoiceMemoSummary } from "@reintersect/voice";
import type { MemoSegmentRow, MemoSpeakerRow } from "./speakers.ts";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Clock, Effect, Either, Option, pipe } from "effect";
import {
  COUNTERPART_KEPT_MIN_OVERLAP,
  COUNTERPART_KEPT_MIN_SHARED_WORDS,
} from "#calls/live/constants";
import { counterpartKeptOverlap, stemWord } from "#calls/live/keptWords";
import { scheduleConversationStatusEvent } from "#circleChat/status/schedule";
import { withoutExistingExternalWaits } from "#people/existingExternalWaits";
import { EXTERNAL_QUOTE_MAX_CHARS } from "./constants.ts";
import { memoSpeakerName } from "./speakers.ts";

export interface MemoExternalItem {
  readonly personId: string;
  readonly probable: boolean;
  readonly segmentSeq: number;
  readonly text: string;
  readonly quote: string | null;
}

export interface MemoExternalItemsOptions {
  readonly summary: VoiceMemoSummary;
  readonly speakers: ReadonlyArray<MemoSpeakerRow>;
  readonly segments: ReadonlyArray<Pick<MemoSegmentRow, "seq" | "text">>;
}

export const memoExternalItems = ({ summary, speakers, segments }: MemoExternalItemsOptions) => {
  const names = Array.map(speakers, (speaker) => ({
    ...memoSpeakerName(speaker),
    probable: isProbableResolution(speaker.resolution),
  }));
  const people = new Map(
    Array.filterMap(names, ({ index, personId }) =>
      Option.map(Option.fromNullable(personId), (id) => [index, id] as const),
    ),
  );
  const externals = new Map(
    Array.filterMap(names, ({ index, personId, external, named, probable }) =>
      pipe(
        Option.fromNullable(personId),
        Option.filter(() => named && external),
        Option.map((id) => [index, { personId: id, probable }] as const),
      ),
    ),
  );
  const personAt = (speakerIndex: number | null) =>
    Option.flatMap(Option.fromNullable(speakerIndex), (index) =>
      Option.fromNullable(people.get(index)),
    );
  const quoteOf = (seq: number) =>
    pipe(
      Array.findFirst(segments, (segment) => segment.seq === seq),
      Option.map(({ text }) => text.trim().slice(0, EXTERNAL_QUOTE_MAX_CHARS)),
      Option.getOrNull,
    );
  const toItem = (speakerIndex: number | null, item: VoiceMemoSummary["items"][number]) =>
    pipe(
      Option.fromNullable(speakerIndex),
      Option.flatMap((index) => Option.fromNullable(externals.get(index))),
      Option.map(
        ({ personId, probable }): MemoExternalItem => ({
          personId,
          probable,
          segmentSeq: item.segmentSeq,
          text: item.text,
          quote: quoteOf(item.segmentSeq),
        }),
      ),
    );

  return {
    waits: Array.filterMap(summary.items, (item) =>
      item.kind === "ask"
        ? Option.filter(
            toItem(item.addressee, item),
            ({ personId }) => !Option.contains(personAt(item.speaker), personId),
          )
        : Option.none(),
    ),
    promises: Array.filterMap(summary.items, (item) =>
      item.kind === "action" ? toItem(item.owner, item) : Option.none(),
    ),
  };
};

export interface OpenPersonPromise {
  readonly id: string;
  readonly personId: string;
  readonly text: string;
}

const LEADING_WORD = /^[^\p{L}\p{N}]*([\p{L}\p{N}]+)/u;

const leadingDeed = (text: string) => stemWord(LEADING_WORD.exec(text.toLowerCase())?.[1] ?? "");

const restates = (earlier: string, later: string) => {
  const { coefficient, shared } = counterpartKeptOverlap(earlier, later);

  return (
    shared >= COUNTERPART_KEPT_MIN_SHARED_WORDS &&
    coefficient >= COUNTERPART_KEPT_MIN_OVERLAP &&
    leadingDeed(earlier) === leadingDeed(later)
  );
};

export interface RestatedPromisesOptions {
  readonly promises: ReadonlyArray<MemoExternalItem>;
  readonly open: ReadonlyArray<OpenPersonPromise>;
}

export const restatedPromises = ({ promises, open }: RestatedPromisesOptions) =>
  Array.partitionMap(promises, (promise) =>
    Option.match(
      Array.findFirst(
        open,
        (earlier) => earlier.personId === promise.personId && restates(earlier.text, promise.text),
      ),
      {
        onNone: () => Either.left(promise),
        onSome: ({ id }) => Either.right({ id, promise }),
      },
    ),
  );

export interface RecordMemoExternalsOptions extends MemoExternalItemsOptions {
  readonly memoId: string;
  readonly organizationId: string;
  readonly teamId: string | null;
  readonly postId: Option.Option<string>;
  readonly senderMemberId: string;
  readonly sentAt: Date;
}

export const recordMemoExternals = Effect.fn("voiceMemos.recordExternals")(
  function* (options: RecordMemoExternalsOptions) {
    const db = yield* PrismaService;

    const { waits, promises: spoken } = memoExternalItems(options);
    const open = yield* db.personPromise
      .findMany({
        where: {
          organizationId: options.organizationId,
          personId: { in: Array.dedupe(Array.map(spoken, ({ personId }) => personId)) },
          status: "open",
          OR: [{ voiceMemoId: null }, { voiceMemoId: { not: options.memoId } }],
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, personId: true, text: true },
      })
      .pipe(
        Effect.when(() => Array.isNonEmptyReadonlyArray(spoken)),
        Effect.map(Option.getOrElse(() => Array.empty<OpenPersonPromise>())),
      );
    const [promises, restated] = restatedPromises({ promises: spoken, open });
    const circle = Option.all({
      teamId: Option.fromNullable(options.teamId),
      postId: options.postId,
    });
    const waitRows = Option.match(circle, {
      onNone: () => [],
      onSome: ({ teamId, postId }) =>
        Array.map(waits, ({ personId, probable, segmentSeq, text }) => ({
          organizationId: options.organizationId,
          teamId,
          postId,
          personId,
          probable,
          since: options.sentAt,
          why: text,
          source: "memo" as const,
          sourceRef: `${options.memoId}:${segmentSeq}`,
        })),
    });
    const promiseRows = Array.map(promises, ({ personId, probable, segmentSeq, text, quote }) => ({
      organizationId: options.organizationId,
      personId,
      probable,
      teamId: options.teamId,
      postId: Option.getOrNull(options.postId),
      owedToMemberId: options.senderMemberId,
      text,
      quote,
      source: "memo" as const,
      sourceKey: `memo:${options.memoId}:${segmentSeq}`,
      voiceMemoId: options.memoId,
    }));

    const freshWaits = yield* withoutExistingExternalWaits(waitRows);
    const recorded = yield* db.conversationExternalWait
      .createMany({ data: freshWaits, skipDuplicates: true })
      .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(freshWaits)));
    const atMs = yield* Clock.currentTimeMillis;

    yield* Effect.transposeMapOption(circle, ({ teamId, postId }) =>
      scheduleConversationStatusEvent({ teamId, postId, event: { _tag: "ExternalWaits" }, atMs }),
    ).pipe(Effect.when(() => Option.exists(recorded, ({ count }) => count > 0)));
    yield* db.personPromise
      .createMany({ data: promiseRows, skipDuplicates: true })
      .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(promiseRows)));
    yield* Effect.forEach(
      restated,
      ({ id, promise: { text, quote } }) =>
        db.personPromise.updateMany({ where: { id, status: "open" }, data: { text, quote } }),
      { discard: true },
    );
    yield* Effect.annotateCurrentSpan({
      "voice_memo.external_waits": waitRows.length,
      "voice_memo.external_promises": promiseRows.length,
      "voice_memo.restated_promises": restated.length,
    });
  },
  logAndIgnoreFailure({ label: "Couldn't record a voice memo's external waits or promises" }),
);

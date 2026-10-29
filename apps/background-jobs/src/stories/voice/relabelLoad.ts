import type { NotifySpeakersRelabeledOptions } from "./types.ts";
import { CallSummarySchema } from "@reintersect/calls";
import { type Prisma, PrismaService } from "@reintersect/database";
import { profileName, userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option, Predicate, Record, Schema } from "effect";
import { MEMO_SPEAKER_SELECT } from "#voiceMemos/speakers";
import { callSummaryChanges, callVoiceSnapshots, memoSummaryChanges } from "./relabel.ts";
import { CALL_SPEAKER_SELECT, participantCreditNames } from "./speakers.ts";

const RELABEL_CALL_SELECT = {
  organizationId: true,
  summary: true,
  summaryAt: true,
  participants: { select: CALL_SPEAKER_SELECT },
} satisfies Prisma.CallSelect;

const RELABEL_MEMO_SELECT = {
  organizationId: true,
  summary: true,
  transcribedAt: true,
  commentId: true,
  memberChatMessageId: true,
  speakers: { orderBy: { index: "asc" }, select: { ...MEMO_SPEAKER_SELECT, labeledAt: true } },
} satisfies Prisma.VoiceMemoSelect;

const StoredMemoCreditsSchema = Schema.Struct({
  credits: Schema.Record({ key: Schema.String, value: Schema.NullOr(Schema.String) }),
});

const creditKeyNames = Effect.fn("stories.voice.creditKeyNames")(function* (
  keys: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(keys)) return new Map<string, string>();

  const ids = Array.dedupe(keys);
  const persons = yield* db.person.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      name: true,
      member: { select: { user: { select: { firstName: true, lastName: true } } } },
    },
  });
  const members = yield* db.member.findMany({
    where: { id: { in: ids } },
    select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
  });

  return new Map([
    ...Array.map(persons, ({ id, name, member }) => [id, profileName(member?.user, name)] as const),
    ...Array.map(members, ({ id, user }) => [id, userDisplayName(user)] as const),
  ]);
});

export const callRelabelPlan = Effect.fn("stories.voice.callRelabelPlan")(function* (
  callId: string,
) {
  const db = yield* PrismaService;

  const found = yield* db.call
    .findUnique({ where: { id: callId }, select: RELABEL_CALL_SELECT })
    .pipe(Effect.map(Option.fromNullable));
  const summarized = Option.flatMap(found, (row) =>
    Option.map(Schema.decodeUnknownOption(CallSummarySchema)(row.summary), (decoded) => ({
      call: row,
      summary: decoded,
    })),
  );

  if (Option.isNone(summarized)) return Option.none<NotifySpeakersRelabeledOptions>();

  const { call, summary } = summarized.value;
  const stored = Array.flatten(Record.values(summary.handleCredits ?? {}));
  const looked = yield* creditKeyNames(stored);
  const names = new Map([...participantCreditNames(call.participants), ...looked]);

  return Option.some<NotifySpeakersRelabeledOptions>({
    organizationId: call.organizationId,
    sourceRef: { kind: "call", id: callId },
    changes: callSummaryChanges({
      summary,
      summaryAt: call.summaryAt,
      participants: call.participants,
      names,
    }),
  });
});

export const memoRelabelPlan = Effect.fn("stories.voice.memoRelabelPlan")(function* (
  memoId: string,
) {
  const db = yield* PrismaService;

  const found = yield* db.voiceMemo
    .findUnique({ where: { id: memoId }, select: RELABEL_MEMO_SELECT })
    .pipe(Effect.map(Option.fromNullable));
  const planned = Option.flatMap(found, (row) =>
    Option.all({
      memo: Option.some(row),
      stored: Schema.decodeUnknownOption(StoredMemoCreditsSchema)(row.summary),
      sourceRef: Option.orElse(
        Option.map(Option.fromNullable(row.commentId), (id) => ({
          kind: "chatMessage" as const,
          id,
        })),
        () =>
          Option.map(Option.fromNullable(row.memberChatMessageId), (id) => ({
            kind: "dmMessage" as const,
            id,
          })),
      ),
    }),
  );

  if (Option.isNone(planned)) return Option.none<NotifySpeakersRelabeledOptions>();

  const { memo, stored, sourceRef } = planned.value;
  const names = yield* creditKeyNames(
    Array.filter(Record.values(stored.credits), Predicate.isNotNull),
  );

  return Option.some<NotifySpeakersRelabeledOptions>({
    organizationId: memo.organizationId,
    sourceRef,
    changes: memoSummaryChanges({
      credits: stored.credits,
      transcribedAt: memo.transcribedAt,
      speakers: memo.speakers,
      names,
    }),
  });
});

export const loadCallVoices = Effect.fn("stories.voice.loadCallVoices")(function* (callId: string) {
  const db = yield* PrismaService;

  const found = yield* db.call
    .findUnique({
      where: { id: callId },
      select: { organizationId: true, participants: { select: CALL_SPEAKER_SELECT } },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(found, ({ organizationId, participants }) => ({
    organizationId,
    voices: callVoiceSnapshots(participants),
  }));
});

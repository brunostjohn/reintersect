import type { Prisma } from "@reintersect/database";
import type { MemoSpeakerName, MemoTranscriptLine } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { profileName } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, Record, String } from "effect";
import { NAMED_RESOLUTIONS } from "./constants.ts";

const PERSON_NAME_SELECT = {
  id: true,
  kind: true,
  name: true,
  member: { select: { user: { select: { firstName: true, lastName: true } } } },
} satisfies Prisma.PersonSelect;

export const MEMO_SPEAKER_SELECT = {
  index: true,
  resolution: true,
  person: { select: { ...PERSON_NAME_SELECT, mergedInto: { select: PERSON_NAME_SELECT } } },
} satisfies Prisma.VoiceMemoSpeakerSelect;

export const MEMO_SEGMENT_SELECT = {
  seq: true,
  startMs: true,
  endMs: true,
  text: true,
  speaker: { select: MEMO_SPEAKER_SELECT },
} satisfies Prisma.VoiceMemoSegmentSelect;

export type MemoSpeakerRow = Prisma.VoiceMemoSpeakerGetPayload<{
  select: typeof MEMO_SPEAKER_SELECT;
}>;

export type MemoSegmentRow = Prisma.VoiceMemoSegmentGetPayload<{
  select: typeof MEMO_SEGMENT_SELECT;
}>;

type PersonNameRow = Prisma.PersonGetPayload<{ select: typeof PERSON_NAME_SELECT }>;

const personName = (person: PersonNameRow) =>
  pipe(
    profileName(person.member?.user, person.name),
    String.trim,
    Option.liftPredicate(String.isNonEmpty),
  );

export const unnamedVoice = (index: number) => `Voice ${index + 1}`;

export const memoSpeakerName = ({ index, resolution, person }: MemoSpeakerRow): MemoSpeakerName =>
  pipe(
    Option.fromNullable(person),
    Option.filter(() => Array.contains(NAMED_RESOLUTIONS, resolution)),
    Option.map((found): PersonNameRow => found.mergedInto ?? found),
    Option.flatMap((resolved) =>
      Option.map(
        personName(resolved),
        (name): MemoSpeakerName => ({
          index,
          personId: resolved.id,
          name,
          external: resolved.kind === "external",
          named: true,
        }),
      ),
    ),
    Option.getOrElse(
      (): MemoSpeakerName => ({
        index,
        personId: null,
        name: unnamedVoice(index),
        external: false,
        named: false,
      }),
    ),
  );

export const memoTranscriptLines = (segments: ReadonlyArray<MemoSegmentRow>) =>
  Array.map(segments, ({ seq, startMs, endMs, text, speaker }): MemoTranscriptLine => {
    const { name, external } = memoSpeakerName(speaker);

    return { seq, startMs, endMs, text, speakerIndex: speaker.index, speakerName: name, external };
  });

export const memoSummaryCredits = (speakers: ReadonlyArray<MemoSpeakerRow>) =>
  Record.fromEntries(
    Array.map(speakers, (speaker) => {
      const { index, personId, named } = memoSpeakerName(speaker);

      return [`${index}`, named ? personId : null] as const;
    }),
  );

export const loadPersistedTranscript = Effect.fn("voiceMemos.loadPersistedTranscript")(function* (
  memoId: string,
) {
  const db = yield* PrismaService;

  const [speakers, segments] = yield* Effect.all(
    [
      db.voiceMemoSpeaker.findMany({
        where: { memoId },
        orderBy: { index: "asc" },
        select: MEMO_SPEAKER_SELECT,
      }),
      db.voiceMemoSegment.findMany({
        where: { memoId },
        orderBy: { seq: "asc" },
        select: MEMO_SEGMENT_SELECT,
      }),
    ],
    { concurrency: 2 },
  );

  return { speakers, segments };
});

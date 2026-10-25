import type { OpenExternalItem } from "#people/openExternalItems";
import type { MemoSegmentRow, MemoSpeakerRow } from "#voiceMemos/speakers";
import type { MemoFixtureSpeaker, MemoSummaryFixture } from "./fixture.ts";
import { memoSummaryPrompt } from "@reintersect/voice";
import { Array, Option, pipe, String } from "effect";
import { SUMMARY_MIN_DURATION_MS, SUMMARY_MIN_WORDS } from "#voiceMemos/constants";
import { memoOpenCandidates } from "#voiceMemos/resolved";
import { memoSpeakerName, memoTranscriptLines } from "#voiceMemos/speakers";

const WHITESPACE_RUN = /\s+/gu;

type MemoPersonRow = NonNullable<MemoSpeakerRow["person"]>;

const fixturePersonId = (index: number) => `person-${index}`;

const speakerRow = ({ index, name, external }: MemoFixtureSpeaker): MemoSpeakerRow => ({
  index,
  resolution: name === null ? "unknown" : "confirmed",
  person: pipe(
    Option.fromNullable(name),
    Option.map(
      (named): MemoPersonRow => ({
        id: fixturePersonId(index),
        kind: external ? "external" : "member",
        name: named,
        member: null,
        mergedInto: null,
      }),
    ),
    Option.getOrNull,
  ),
});

const segmentRows = (fixture: MemoSummaryFixture, speakers: ReadonlyArray<MemoSpeakerRow>) =>
  Array.filterMap(fixture.lines, ({ seq, speaker, text }, position) =>
    Option.map(
      Array.findFirst(speakers, ({ index }) => index === speaker),
      (row): MemoSegmentRow => ({
        seq,
        text,
        speaker: row,
        startMs: Math.floor((fixture.durationMs * position) / fixture.lines.length),
        endMs: Math.floor((fixture.durationMs * (position + 1)) / fixture.lines.length),
      }),
    ),
  );

export const prepareMemoSummary = (fixture: MemoSummaryFixture) => {
  const speakers = Array.map(fixture.speakers, speakerRow);
  const lines = memoTranscriptLines(segmentRows(fixture, speakers));
  const candidates = memoOpenCandidates({
    speakers,
    items: Array.map(
      fixture.open,
      ({ id, speaker, target, text }): OpenExternalItem => ({
        target,
        id,
        personId: fixturePersonId(speaker),
        text,
      }),
    ),
  });
  const transcript = Array.join(
    Array.map(lines, ({ text }) => text),
    " ",
  );
  const words = Array.filter(transcript.split(WHITESPACE_RUN), String.isNonEmpty).length;

  return {
    speakers,
    lines,
    candidates,
    transcript,
    words,
    short: fixture.durationMs < SUMMARY_MIN_DURATION_MS || words < SUMMARY_MIN_WORDS,
    seqs: new Set(Array.map(lines, ({ seq }) => seq)),
    speakerIndexes: new Set(Array.map(speakers, ({ index }) => index)),
    request: memoSummaryPrompt({
      circleName: fixture.circleName,
      speakers: Array.map(speakers, (row) => {
        const { index, name, external, personId } = memoSpeakerName(row);

        return { index, name, external, isSender: personId === fixturePersonId(fixture.sender) };
      }),
      lines,
      open: candidates,
    }),
  };
};

export type PreparedMemoSummary = ReturnType<typeof prepareMemoSummary>;

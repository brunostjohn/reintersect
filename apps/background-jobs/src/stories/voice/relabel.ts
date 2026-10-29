import type { CallSummary } from "@reintersect/calls";
import type { MemoSpeakerRow } from "#voiceMemos/speakers";
import type { MemoSummaryCredits } from "#voiceMemos/types";
import type { CallSpeakerRow } from "./speakers.ts";
import type {
  SessionSpeakerSnapshot,
  StorySpeakerChange,
  StorySpeakerCreditFact,
} from "./types.ts";
import { UNKNOWN_MEMBER_NAME } from "@reintersect/effect/utils";
import { isProbableResolution } from "@reintersect/voice";
import { Array, HashMap, Option, pipe, Record } from "effect";
import { STORY_RELABEL_MAX_CHANGES } from "#stories/jobs/contract";
import { memoSpeakerName, unnamedVoice } from "#voiceMemos/speakers";
import { callSpeakersOf, speakerCreditFact } from "./speakers.ts";

export interface LabeledMemoSpeakerRow extends MemoSpeakerRow {
  readonly labeledAt: Date | null;
}

export interface CallSummaryChangesOptions {
  readonly summary: CallSummary;
  readonly summaryAt: Date | null;
  readonly participants: ReadonlyArray<CallSpeakerRow>;
  readonly names: ReadonlyMap<string, string>;
}

export interface MemoSummaryChangesOptions {
  readonly credits: MemoSummaryCredits;
  readonly transcribedAt: Date | null;
  readonly speakers: ReadonlyArray<LabeledMemoSpeakerRow>;
  readonly names: ReadonlyMap<string, string>;
}

interface CreditBaseline {
  readonly after: StorySpeakerCreditFact;
  readonly sameCredit: boolean;
  readonly beforeName: string;
  readonly labeledSince: boolean;
}

const sameFact = (left: StorySpeakerCreditFact, right: StorySpeakerCreditFact) =>
  left.name === right.name && left.probable === right.probable;

const settledChanges = (changes: ReadonlyArray<StorySpeakerChange>) =>
  pipe(
    changes,
    Array.filter(({ before, after }) => !sameFact(before, after)),
    Array.dedupeWith(
      (left, right) => sameFact(left.before, right.before) && sameFact(left.after, right.after),
    ),
    Array.take(STORY_RELABEL_MAX_CHANGES),
  );

const labeledAfter = (labeledAt: Date | null, baselineAt: Date | null) =>
  labeledAt !== null && baselineAt !== null && labeledAt.getTime() > baselineAt.getTime();

const change = (before: StorySpeakerCreditFact, after: StorySpeakerCreditFact) => ({
  before,
  after,
});

const changeOf = ({ after, sameCredit, beforeName, labeledSince }: CreditBaseline) =>
  sameCredit
    ? Option.liftPredicate(
        change({ name: after.name, probable: true }, after),
        () => labeledSince && !after.probable,
      )
    : Option.some(change({ name: beforeName, probable: false }, after));

export const snapshotChanges = (
  before: ReadonlyArray<SessionSpeakerSnapshot>,
  after: ReadonlyArray<SessionSpeakerSnapshot>,
) =>
  settledChanges(
    Array.filterMap(after, (now) =>
      Option.map(
        Array.findFirst(before, ({ key }) => key === now.key),
        (was) => change(was.credit, now.credit),
      ),
    ),
  );

export const callVoiceSnapshots = (participants: ReadonlyArray<CallSpeakerRow>) => {
  const speakers = callSpeakersOf(participants);

  return Array.filterMap(participants, (row) =>
    Option.filter(
      Option.map(
        HashMap.get(speakers, row.id),
        (speaker): SessionSpeakerSnapshot => ({ key: row.id, credit: speakerCreditFact(speaker) }),
      ),
      () => row.kind === "voice",
    ),
  );
};

const callCreditKey = ({ id, memberId, personId, person }: CallSpeakerRow) =>
  memberId ?? person?.mergedIntoId ?? personId ?? id;

export const callSummaryChanges = ({
  summary,
  summaryAt,
  participants,
  names,
}: CallSummaryChangesOptions) => {
  const speakers = callSpeakersOf(participants);
  const handleOf = new Map(
    Array.flatMap(Record.toEntries(summary.handles ?? {}), ([handle, participantIds]) =>
      Array.map(participantIds, (participantId) => [participantId, handle] as const),
    ),
  );

  return settledChanges(
    Array.filterMap(participants, (row) =>
      pipe(
        Option.all({
          speaker: HashMap.get(speakers, row.id),
          stored: Option.flatMap(Option.fromNullable(handleOf.get(row.id)), (handle) =>
            Option.fromNullable(summary.handleCredits?.[handle]),
          ),
        }),
        Option.filter(() => row.kind === "voice"),
        Option.flatMap(({ speaker, stored }) =>
          changeOf({
            after: speakerCreditFact(speaker),
            sameCredit: Array.contains(stored, callCreditKey(row)),
            beforeName: Option.getOrElse(
              Option.flatMap(Array.head(stored), (key) => Option.fromNullable(names.get(key))),
              () => UNKNOWN_MEMBER_NAME,
            ),
            labeledSince: labeledAfter(row.voiceLabeledAt, summaryAt),
          }),
        ),
      ),
    ),
  );
};

export const memoSummaryChanges = ({
  credits,
  transcribedAt,
  speakers,
  names,
}: MemoSummaryChangesOptions) =>
  settledChanges(
    Array.filterMap(speakers, (row) => {
      const current = memoSpeakerName(row);
      const currentCredit = current.named ? current.personId : null;

      return Option.flatMap(Record.get(credits, `${row.index}`), (stored) =>
        changeOf({
          after: {
            name: current.name,
            probable: current.named && isProbableResolution(row.resolution),
          },
          sameCredit: stored === currentCredit,
          beforeName: Option.getOrElse(
            Option.flatMap(Option.fromNullable(stored), (personId) =>
              Option.fromNullable(names.get(personId)),
            ),
            () => unnamedVoice(row.index),
          ),
          labeledSince: row.resolution === "labeled" && labeledAfter(row.labeledAt, transcribedAt),
        }),
      );
    }),
  );

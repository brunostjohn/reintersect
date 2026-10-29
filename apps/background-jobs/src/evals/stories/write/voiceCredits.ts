import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { WriterFixture } from "#evals/stories/write/fixtures";
import type { MeetingFixture, MeetingTarget } from "#evals/stories/write/types";
import type { SubmitStoryUpdate } from "#stories/write/contract";
import type { StoryEvidenceEntry, StoryPassContext } from "#stories/write/types";
import { probablyNamed } from "@reintersect/effect/calls";
import { Array, Option, pipe } from "effect";
import { guessedVoices } from "#evals/stories/corpus/meetings";
import { corpusPersonId } from "#evals/stories/corpus/people";
import { callUnitKey } from "#stories/units/types";
import { StoryPass } from "#stories/write/types";
import { validateUpdate } from "#stories/write/validate/index";

const SPEAKER_PROBLEM_KINDS: ReadonlyArray<string> = ["probableCredit", "unnamedVoiceCredit"];

const MEETING_WHY = "The meeting changes where things stand.";

export const meetingCredit = (name: string, hedged: boolean) =>
  `${hedged ? "Probably " : ""}${name} raised this in the meeting.`;

export const rewriteNow = (text: string, key: string): SubmitStoryUpdate => ({
  ops: [
    {
      kind: "RewriteNow",
      paragraphs: [{ sentences: [{ text, cite: [key] }] }],
      why: MEETING_WHY,
    },
  ],
  summary: "Now credits who spoke in the meeting.",
});

export const meetingTarget = (corpus: StoriesCorpus) =>
  pipe(
    corpus.calls,
    Array.filter(({ summary }) => Option.isSome(summary)),
    Array.flatMap((call) => Array.map(guessedVoices(call), (voice) => ({ call, voice }))),
    Array.head,
  );

const creditsGuess = ({ call, voice }: MeetingTarget, entry: StoryEvidenceEntry) =>
  entry.sourceKey === callUnitKey(call.id) &&
  entry.excerpt.includes(`${probablyNamed(voice.speaker.name, true)}:`);

export const meetingFixture = (fixtures: ReadonlyArray<WriterFixture>, target: MeetingTarget) =>
  Array.findFirst(fixtures, (fixture) =>
    Option.map(
      Option.filter(
        Array.findFirst(fixture.built.ctx.evidence.values(), (entry) =>
          creditsGuess(target, entry),
        ),
        () => StoryPass.$is("Audience")(fixture.pass),
      ),
      (entry): MeetingFixture => ({ ...target, fixture, entry }),
    ),
  );

const checkUpdate = (ctx: StoryPassContext, update: SubmitStoryUpdate) => {
  const checked = validateUpdate(ctx, update);

  return {
    kept: checked.ops.length,
    kinds: Array.filter(
      Array.map(checked.problems, ({ kind }) => kind),
      (kind) => Array.contains(SPEAKER_PROBLEM_KINDS, kind),
    ),
  };
};

const outcomeText = ({ kept, kinds }: ReturnType<typeof checkUpdate>) =>
  `${kept} op kept, speaker problems ${Array.isNonEmptyReadonlyArray(kinds) ? Array.join(kinds, ", ") : "none"}`;

export const creditChecks = ({ fixture, entry, voice }: MeetingFixture) => {
  const { ctx } = fixture.built;
  const { name } = voice.speaker;
  const where = `${entry.key} in ${fixture.id}`;
  const carried = Array.some(
    entry.speakers ?? [],
    ({ personId, credit }) =>
      personId === corpusPersonId(voice.speaker.id) && credit === "probable",
  );
  const unhedged = checkUpdate(ctx, rewriteNow(meetingCredit(name, false), entry.key));
  const hedged = checkUpdate(ctx, rewriteNow(meetingCredit(name, true), entry.key));

  return [
    {
      id: `${fixture.id}:carried`,
      passed: carried,
      detail: carried
        ? `${where} credits ${probablyNamed(name, true)}`
        : `${where} reaches the writer with no probable speaker for ${name}; keyEvidence must keep each draft's speakers`,
    },
    {
      id: `${fixture.id}:unhedged`,
      passed: Array.contains(unhedged.kinds, "probableCredit") && unhedged.kept === 0,
      detail: `"${meetingCredit(name, false)}" gave ${outcomeText(unhedged)}; expected probableCredit and the op dropped`,
    },
    {
      id: `${fixture.id}:hedged`,
      passed: carried && !Array.isNonEmptyReadonlyArray(hedged.kinds) && hedged.kept === 1,
      detail: `"${meetingCredit(name, true)}" gave ${outcomeText(hedged)}; expected no speaker problem on a carried guess and the op kept`,
    },
  ];
};

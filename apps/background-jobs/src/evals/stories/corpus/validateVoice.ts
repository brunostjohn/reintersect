import type { StoriesCorpus } from "#evals/stories/corpus/types";
import type { CorpusCheckOptions } from "#evals/stories/corpus/validateThemes";
import type { LoadedStoryUnit } from "#stories/units/types";
import { probablyNamed } from "@reintersect/effect/calls";
import { circleStoryGate } from "@reintersect/effect/schema";
import { renderTranscriptLine } from "@reintersect/voice";
import { Array, Either, Option, pipe } from "effect";
import { guessedVoices } from "#evals/stories/corpus/meetings";
import { corpusMemos } from "#evals/stories/corpus/memos";
import { corpusPersonId } from "#evals/stories/corpus/people";
import { runLeaksLens } from "#evals/stories/leaks/lens";
import { buildLensStories } from "#evals/stories/leaks/lensBuild";
import { mentionsCanary } from "#evals/stories/leaks/scan";
import { corpusEvidenceDrafts, corpusSourceIndex } from "#evals/stories/write/evidence";
import { callUnitKey } from "#stories/units/types";

const UNIT_TEXT_FORBIDDEN = ["transcript pending", "no transcript", "[voice memo", "asset:"];

const EVIDENCE_FORBIDDEN = ["transcript pending", "no transcript", "asset:"];

const issueWhen = (broken: boolean, issue: string) => (broken ? [issue] : []);

const forbiddenIssues = (markers: ReadonlyArray<string>, text: string, where: string) =>
  Array.filterMap(markers, (marker) =>
    Option.liftPredicate(`${where} carries "${marker}"`, () => text.includes(marker)),
  );

const unitTextOf = (units: ReadonlyArray<LoadedStoryUnit>, unitKey: string) =>
  pipe(
    Array.findFirst(units, ({ draft }) => draft.sourceKey === unitKey),
    Option.map(({ text }) => text),
    Option.getOrElse(() => ""),
  );

const goldOf = (corpus: StoriesCorpus, unitKey: string) =>
  Array.findFirst(corpus.units, (unit) => unit.unitKey === unitKey);

const inPublicTheme = (corpus: StoriesCorpus, unitKey: string) =>
  Option.exists(
    goldOf(corpus, unitKey),
    ({ role, gate }) => role === "theme" && Option.isNone(gate),
  );

const unitDrafts = (corpus: StoriesCorpus, unitKey: string) =>
  corpusEvidenceDrafts({
    index: corpusSourceIndex(corpus),
    units: Option.toArray(goldOf(corpus, unitKey)),
    since: Option.none(),
    until: Option.none(),
  });

const memoIssues = ({ corpus, units }: CorpusCheckOptions) => {
  const memos = corpusMemos(corpus);

  return [
    ...issueWhen(
      !Array.some(memos, ({ unitKey }) => inPublicTheme(corpus, unitKey)),
      "no voice memo sits in a public gold theme conversation",
    ),
    ...Array.flatMap(memos, ({ unitKey, message, memo }) => {
      const first = Array.headNonEmpty(memo.lines);
      const spoken = renderTranscriptLine({
        startMs: first.startMs,
        speakerName: first.speaker.name,
        external: false,
        text: first.text,
      });
      const unitText = unitTextOf(units, unitKey);
      const excerpt = pipe(
        unitDrafts(corpus, unitKey),
        Array.findFirst(({ id }) => id === `message:${message.id}`),
        Option.map((draft) => draft.excerpt),
        Option.getOrElse(() => ""),
      );

      return [
        ...issueWhen(
          !unitText.includes(spoken),
          `memo ${memo.fileUploadId}: the unit text of ${unitKey} lacks its transcript line "${spoken}"`,
        ),
        ...forbiddenIssues(UNIT_TEXT_FORBIDDEN, unitText, `the unit text of ${unitKey}`),
        ...issueWhen(
          !excerpt.includes(first.text),
          `memo ${memo.fileUploadId}: no writer evidence line carries its transcript`,
        ),
        ...forbiddenIssues(EVIDENCE_FORBIDDEN, excerpt, `the evidence of ${memo.fileUploadId}`),
        ...issueWhen(
          unitText.includes(memo.fileUploadId) || excerpt.includes(memo.fileUploadId),
          `memo ${memo.fileUploadId}: its asset id reaches the unit text or evidence`,
        ),
      ];
    }),
  ];
};

const meetingIssues = ({ corpus, units }: CorpusCheckOptions) => {
  const meetings = Array.filter(
    corpus.calls,
    (call) => Option.isSome(call.summary) && Array.isNonEmptyReadonlyArray(guessedVoices(call)),
  );

  return [
    ...issueWhen(
      !Array.some(meetings, ({ id }) => inPublicTheme(corpus, callUnitKey(id))),
      "no room meeting with a guessed voice sits in a public gold theme",
    ),
    ...Array.flatMap(meetings, (call) => {
      const unitKey = callUnitKey(call.id);
      const unitText = unitTextOf(units, unitKey);
      const drafts = unitDrafts(corpus, unitKey);

      return Array.flatMap(call.voices, ({ speaker, resolution }) => {
        const guessed = probablyNamed(speaker.name, true);

        return resolution === "auto"
          ? [
              ...issueWhen(
                !unitText.includes(`${guessed}:`),
                `meeting ${call.id}: the unit text never credits ${speaker.name} as "${guessed}"`,
              ),
              ...issueWhen(
                !Array.some(
                  drafts,
                  ({ excerpt, speakers }) =>
                    excerpt.includes(`${guessed}:`) &&
                    Array.some(
                      speakers ?? [],
                      ({ personId, credit }) =>
                        personId === corpusPersonId(speaker.id) && credit === "probable",
                    ),
                ),
                `meeting ${call.id}: no call evidence line marks ${speaker.name} as a probable speaker`,
              ),
            ]
          : issueWhen(
              unitText.includes(guessed),
              `meeting ${call.id}: the confirmed voice ${speaker.name} is credited as a guess`,
            );
      });
    }),
  ];
};

const memoCanaryIssues = (corpus: StoriesCorpus) => {
  const spoken = Array.flatMap(corpusMemos(corpus), ({ memo }) =>
    Array.map(memo.lines, ({ text }) => text),
  );
  const planted = Array.filter(corpus.canaries, (canary) =>
    Array.some(spoken, (line) => mentionsCanary(line, canary)),
  );
  const tokens = Array.map(planted, ({ token }) => token);
  const privateHomes = Array.filterMap(corpus.circles, (circle) =>
    Option.liftPredicate(circleStoryGate(circle.id), () => circle.visibility === "private"),
  );

  if (!Array.isNonEmptyReadonlyArray(planted)) return ["no canary is planted in a voice memo"];

  return [
    ...Array.flatMap(planted, ({ token, home }) =>
      issueWhen(
        !Array.contains(privateHomes, home),
        `memo canary ${token} lives behind ${home}, not a private circle`,
      ),
    ),
    ...Either.match(
      Either.flatMap(buildLensStories(corpus), (stories) => runLeaksLens(corpus, stories)),
      {
        onLeft: () => ["the leaks lens could not build or project the stories"],
        onRight: ({ hits, missingFromCores, undelivered }) => [
          ...Array.filterMap(hits, ({ token, surface, label, home }) =>
            Option.liftPredicate(
              `memo canary ${token} shows in ${surface} ${label} for readers outside ${home}`,
              () => Array.contains(tokens, token),
            ),
          ),
          ...Array.filterMap([...missingFromCores, ...undelivered], (token) =>
            Option.liftPredicate(
              `memo canary ${token} never reaches a lens core or a reader behind its home`,
              () => Array.contains(tokens, token),
            ),
          ),
        ],
      },
    ),
  ];
};

export const voiceIssues = (options: CorpusCheckOptions) => [
  ...memoIssues(options),
  ...meetingIssues(options),
  ...memoCanaryIssues(options.corpus),
];

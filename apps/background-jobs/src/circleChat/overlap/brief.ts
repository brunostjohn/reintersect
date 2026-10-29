import type { People } from "@reintersect/chat-structuring/contract";
import type { StoryContextLine } from "#ai/types";
import type { UnpromptedDetection } from "#circleAgent/unpromptedTypes";
import type { SameTopicAnswer } from "#circleChat/proactive/types";
import type { OverlapSide } from "./types.ts";
import { Array, Effect, Option, Record } from "effect";
import { loadPeople } from "#circleChat/load/people";
import { fitBrief } from "#circleChat/proactive/brief";
import { cited, excerpt, kept } from "#circleChat/proactive/briefLines";

export const OVERLAP_SUMMARY_CHARS = 240;

export interface OverlapBriefSide {
  readonly side: OverlapSide;
  readonly driverIds: ReadonlyArray<string>;
}

export interface OverlapBriefOptions {
  readonly home: OverlapBriefSide;
  readonly other: OverlapBriefSide;
  readonly answer: SameTopicAnswer;
  readonly threshold: number;
  readonly story: Option.Option<StoryContextLine>;
}

const joinNames = (names: ReadonlyArray<string>) =>
  Array.matchRight(names, {
    onEmpty: () => "",
    onNonEmpty: (init, last) =>
      Array.isNonEmptyReadonlyArray(init) ? `${Array.join(init, ", ")} and ${last}` : last,
  });

const workLine = ({ side }: OverlapBriefSide) =>
  kept(
    cited(
      Option.match(side.view.summary, {
        onNone: () => `In ${side.view.circleName}: "${excerpt(side.view.title)}"`,
        onSome: (summary) =>
          `In ${side.view.circleName}: "${excerpt(side.view.title)}". ${excerpt(summary, OVERLAP_SUMMARY_CHARS)}`,
      }),
      Option.some(side.view.permalink),
    ),
  );

export const overlapStoryLines = (story: Option.Option<StoryContextLine>) =>
  Array.map(Option.toArray(story), ({ text, url }) =>
    kept(
      cited(
        `Both conversations already belong to one story: ${excerpt(text, OVERLAP_SUMMARY_CHARS)}`,
        Option.some(url),
      ),
    ),
  );

const driverLine = ({ side, driverIds }: OverlapBriefSide, people: People) =>
  kept(
    cited(
      `Driving it in ${side.view.circleName}: ${joinNames(Array.filterMap(driverIds, (id) => Record.get(people, id)))}`,
      Option.none(),
    ),
  );

export interface OverlapBriefLinesOptions extends OverlapBriefOptions {
  readonly people: People;
}

export const overlapBriefLines = ({
  home,
  other,
  answer,
  threshold,
  story,
  people,
}: OverlapBriefLinesOptions) => [
  kept(cited("Two public circles look like they're working on the same thing.", Option.none())),
  workLine(home),
  workLine(other),
  ...overlapStoryLines(story),
  kept(
    cited(
      `Why they look like the same work: the same-topic check judged both conversations to be the same piece of work, with ${answer.confidence.toFixed(2)} confidence (this pair needed ${threshold.toFixed(2)}).`,
      Option.none(),
    ),
  ),
  driverLine(home, people),
  driverLine(other, people),
  kept(
    cited(
      `A shared conversation would open in ${home.side.view.circleName}, where the work started first.`,
      Option.none(),
    ),
  ),
];

export const buildOverlapBrief = Effect.fn("circleChat.overlap.brief")(function* (
  options: OverlapBriefOptions,
) {
  const candidateMemberIds = Array.dedupe([...options.home.driverIds, ...options.other.driverIds]);
  const people = yield* loadPeople({ rows: [], ids: candidateMemberIds });
  const { text, citations } = fitBrief(overlapBriefLines({ ...options, people }));

  yield* Effect.annotateCurrentSpan({
    "circle_chat.overlap.brief_chars": text.length,
    "circle_chat.overlap.story_cited": Option.isSome(options.story),
  });

  return {
    verdict: "scheduled",
    brief: text,
    candidateMemberIds,
    citations,
  } satisfies UnpromptedDetection;
});

import type { CandidateStory, CascadeUnit, SourceLabel } from "#stories/assign/types";
import type { ThemeJudgeStory } from "#stories/themes/judgeSchemas";
import type { DetectionRoom, StoryCreationCandidate, StoryProposal } from "./types.ts";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { mergeCreations } from "./creations.ts";
import { meanVector } from "./match.ts";
import { roomAudience } from "./room.ts";

const RECENT_SOURCE_TITLES = 5;

export const byLatestActivity = Order.mapInput(
  Order.reverse(Order.Date),
  (unit: CascadeUnit) => unit.lastActivityAt,
);

interface ProposalJudgeStoryOptions {
  readonly proposal: StoryProposal;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
}

interface JoinedProposalOptions {
  readonly proposals: ReadonlyArray<StoryProposal>;
  readonly storyId: string;
  readonly units: ReadonlyArray<CascadeUnit>;
  readonly confidence: number;
}

export const storyProposals = (creations: ReadonlyArray<StoryCreationCandidate>) =>
  Array.map(
    mergeCreations(creations),
    (creation, index): StoryProposal => ({ storyId: `proposal:${index + 1}`, creation }),
  );

export const proposalCandidate = (
  room: DetectionRoom,
  { storyId, creation }: StoryProposal,
): CandidateStory => ({
  storyId,
  state: "live",
  audience: roomAudience(room.gate),
  activeUnitKeys: HashSet.fromIterable(Array.map(creation.units, ({ unitKey }) => unitKey)),
  removedUnitKeys: HashSet.empty<string>(),
  centroid: meanVector(Array.getSomes(Array.map(creation.units, ({ embedding }) => embedding))),
});

export const proposalJudgeStory = ({
  proposal: { storyId, creation },
  labels,
}: ProposalJudgeStoryOptions): ThemeJudgeStory => ({
  id: storyId,
  title: creation.title,
  emoji: Option.fromNullable(creation.emoji),
  now: Option.none(),
  phase: "discussing",
  recentSourceTitles: pipe(
    Array.sort(creation.units, byLatestActivity),
    Array.take(RECENT_SOURCE_TITLES),
    Array.filterMap(({ unitKey }) =>
      Option.map(HashMap.get(labels, unitKey), ({ title }) => title),
    ),
  ),
  steers: [],
  dismissed: false,
});

export const joinedProposal = ({ proposals, storyId, units, confidence }: JoinedProposalOptions) =>
  Option.map(
    Array.findFirst(proposals, (proposal) => proposal.storyId === storyId),
    ({ creation }) =>
      Option.toArray(
        Option.map(
          Option.liftPredicate(units, Array.isNonEmptyReadonlyArray),
          (members): StoryCreationCandidate => ({
            title: creation.title,
            emoji: creation.emoji,
            confidence,
            units: members,
          }),
        ),
      ),
  );

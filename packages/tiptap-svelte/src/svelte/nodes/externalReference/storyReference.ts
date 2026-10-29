import type {
  ReintersectStoryData,
  ReintersectStoryOutsidePerson,
  ReintersectStoryWaitingPersonData,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe, String } from "effect";

type StoryWaitingSource = Pick<ReintersectStoryData, "phase" | "waitingOnMemberIds">;

type StoryOutsideSource = Pick<
  ReintersectStoryData,
  "phase" | "waitingOnPersonIds" | "waitingOnProbablePersonIds"
>;

type StoryPhaseSource = Pick<
  ReintersectStoryData,
  "phase" | "waitingOnMemberIds" | "waitingOnLabel"
>;

export type StoryLifecycle = "dismissed" | "archived";

interface StoryWaitingOptions {
  readonly story: StoryWaitingSource;
  readonly viewerId: string | undefined;
}

interface StoryPhaseLabelOptions {
  readonly story: StoryPhaseSource;
  readonly viewerId: string | undefined;
  readonly waitingName: Option.Option<string>;
  readonly outside: ReadonlyArray<ReintersectStoryOutsidePerson>;
}

interface StoryOutsideWaitersOptions {
  readonly story: StoryOutsideSource;
  readonly people: ReadonlyArray<ReintersectStoryWaitingPersonData>;
}

type WaitingLead =
  | { readonly kind: "viewer"; readonly others: number }
  | { readonly kind: "member"; readonly name: string; readonly others: number }
  | { readonly kind: "written"; readonly label: string }
  | {
      readonly kind: "outside";
      readonly person: ReintersectStoryOutsidePerson;
      readonly others: number;
    }
  | { readonly kind: "nobody" };

const waitsOn = ({ story, viewerId }: StoryWaitingOptions) =>
  viewerId !== undefined && Array.contains(story.waitingOnMemberIds, viewerId);

export const storyWaitsOnViewer = ({ story, viewerId }: StoryWaitingOptions) =>
  story.phase === "waiting" && waitsOn({ story, viewerId });

export const storyWaitingMemberId = ({ story, viewerId }: StoryWaitingOptions) =>
  story.phase === "waiting" && !waitsOn({ story, viewerId })
    ? Array.head(story.waitingOnMemberIds)
    : Option.none<string>();

export const storyWaitingPersonIds = ({ phase, waitingOnPersonIds }: StoryOutsideSource) =>
  phase === "waiting" ? Array.dedupe(waitingOnPersonIds) : [];

export const storyOutsideWaiters = ({ story, people }: StoryOutsideWaitersOptions) =>
  Array.filterMap(storyWaitingPersonIds(story), (personId) =>
    Option.map(
      Array.findFirst(people, ({ id }) => id === personId),
      ({ name }): ReintersectStoryOutsidePerson => ({
        personId,
        name,
        probable: Array.contains(story.waitingOnProbablePersonIds, personId),
      }),
    ),
  );

export const storyLifecycleOf = ({
  dismissed,
  archived,
}: Pick<ReintersectStoryData, "dismissed" | "archived">) => {
  if (dismissed) return Option.some<StoryLifecycle>("dismissed");

  return archived ? Option.some<StoryLifecycle>("archived") : Option.none<StoryLifecycle>();
};

const writtenLabel = (waitingOnLabel: string | null) =>
  pipe(
    Option.fromNullable(waitingOnLabel),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );

const outsideLead = (
  outside: ReadonlyArray<ReintersectStoryOutsidePerson>,
  others: number,
): WaitingLead =>
  Option.match(Array.head(outside), {
    onNone: () => ({ kind: "nobody" }),
    onSome: (person) => ({ kind: "outside", person, others }),
  });

const waitingLead = ({
  story,
  viewerId,
  waitingName,
  outside,
}: StoryPhaseLabelOptions): WaitingLead => {
  const others = story.waitingOnMemberIds.length + outside.length - 1;

  if (waitsOn({ story, viewerId })) return { kind: "viewer", others };
  if (Option.isSome(waitingName)) return { kind: "member", name: waitingName.value, others };

  return Option.match(writtenLabel(story.waitingOnLabel), {
    onSome: (label): WaitingLead => ({ kind: "written", label }),
    onNone: () => outsideLead(outside, others),
  });
};

const waitingOnName = (name: string, others: number) =>
  others > 0
    ? m.circle_chat_status_waiting_on_group({ name, count: others })
    : m.circle_chat_status_waiting_on({ name });

export const storyPhaseLabel = (options: StoryPhaseLabelOptions) => {
  const phase = m.circle_chat_status_phase({ phase: options.story.phase });
  if (options.story.phase !== "waiting") return phase;

  return Match.value(waitingLead(options)).pipe(
    Match.discriminatorsExhaustive("kind")({
      viewer: ({ others }) =>
        others === 0
          ? m.circle_chat_status_waiting_on_you()
          : m.circle_chat_status_waiting_on_you_group({ count: others }),
      member: ({ name, others }) => waitingOnName(name, others),
      written: ({ label }) => m.circle_chat_status_waiting_on({ name: label }),
      outside: ({ person, others }) => waitingOnName(person.name, others),
      nobody: () => phase,
    }),
  );
};

export const storyOutsideLead = (options: StoryPhaseLabelOptions) => {
  if (options.story.phase !== "waiting") return Option.none<ReintersectStoryOutsidePerson>();

  const lead = waitingLead(options);

  return lead.kind === "outside"
    ? Option.some(lead.person)
    : Option.none<ReintersectStoryOutsidePerson>();
};

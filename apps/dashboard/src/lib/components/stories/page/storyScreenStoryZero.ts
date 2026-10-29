// i18n-ignore-file: Storybook fake Zero data for the story screen
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { LiveScenario } from "$lib/components/stories/live/storyLiveFixtures";
import { Array, Match, Option, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { historyMomentRows } from "$lib/components/stories/aside/storyHistoryFixtures";
import { liveStoryViews } from "$lib/components/stories/live/storyLiveStoryZero";
import { storyOutsideRow, storyPerson } from "$lib/components/stories/storiesFixtures";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
import { screenStory } from "./storyScreenFixtures";

export type StoryScreenReads = "ready" | "loading" | "error";

export interface StoryScreenViewsOptions {
  readonly reads?: StoryScreenReads;
  readonly sources?: LiveScenario;
  readonly moments?: number;
}

const LIVE_QUERIES: ReadonlySet<string> = new Set([
  "stories.sources",
  "stories.activity",
  "stories.settled",
  "stories.runMessages",
  "circleChat.relatedCard",
  "citations.citedSource",
  "circles.byId",
  "connect.forCircle",
]);

const PersonArgs = Schema.Struct({ memberId: Schema.String });

const TypersArgs = Schema.Struct({ typers: Schema.Array(Schema.String) });

const WaitingPeopleArgs = Schema.Struct({ personIds: Schema.Array(Schema.String) });

const LimitArgs = Schema.Struct({ limit: Schema.Number });

const VIEWER = {
  id: STORY_ZERO_SESSION.memberId,
  organizationId: STORY_ZERO_SESSION.orgId,
  deactivated: false,
  user: {
    id: STORY_ZERO_SESSION.userId,
    name: "Sam Rivera",
    firstName: "Sam",
    lastName: "Rivera",
    image: null,
    imageTransformedAt: null,
  },
  presence: undefined,
};

const settled = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const personOf = (memberId: string) =>
  memberId === STORY_ZERO_SESSION.memberId ? VIEWER : storyPerson(memberId);

const decoded = <A, I>(schema: Schema.Schema<A, I>, args: unknown) =>
  Schema.decodeUnknownOption(schema)(args);

interface ScenarioViewOptions {
  readonly scenario: LiveScenario;
  readonly empty: unknown;
  readonly pending: unknown;
  readonly ready: () => unknown;
}

const scenarioView = ({ scenario, empty, pending, ready }: ScenarioViewOptions) =>
  Match.value(scenario).pipe(
    Match.when("loading", (): StoryZeroView => ({ current: pending, details: UNKNOWN })),
    Match.when("error", (): StoryZeroView => ({ current: pending, details: ERRORED })),
    Match.when("empty", () => settled(empty)),
    Match.orElse(() => settled(ready())),
  );

interface ScreenViewOptions {
  readonly sources: LiveScenario;
  readonly moments: number;
}

const screenView =
  ({ sources, moments }: ScreenViewOptions) =>
  (queryName: string | undefined, args: unknown) =>
    Match.value(queryName).pipe(
      Match.when("people.person", () =>
        settled(
          Option.getOrUndefined(
            Option.map(decoded(PersonArgs, args), ({ memberId }) => personOf(memberId)),
          ),
        ),
      ),
      Match.when("people.typersMembers", () =>
        settled(
          Option.match(decoded(TypersArgs, args), {
            onNone: () => [],
            onSome: ({ typers }) =>
              Array.filterMap(typers, (id) => Option.fromNullable(personOf(id))),
          }),
        ),
      ),
      Match.when("stories.waitingPeople", () =>
        settled(
          Option.match(decoded(WaitingPeopleArgs, args), {
            onNone: () => [],
            onSome: ({ personIds }) =>
              Array.filterMap(personIds, (id) => Option.fromNullable(storyOutsideRow(id))),
          }),
        ),
      ),
      Match.when("stories.byId", () =>
        scenarioView({
          scenario: sources,
          empty: screenStory({ participantMemberIds: [] }),
          pending: undefined,
          ready: () => screenStory(),
        }),
      ),
      Match.when("stories.historyMoments", () =>
        scenarioView({
          scenario: sources,
          empty: [],
          pending: [],
          ready: () =>
            historyMomentRows({
              count: moments,
              limit: Option.match(decoded(LimitArgs, args), {
                onNone: () => moments,
                onSome: ({ limit }) => limit,
              }),
            }),
        }),
      ),
      Match.orElse(() => settled(undefined)),
    );

export const storyScreenViews = ({
  reads = "ready",
  sources = "populated",
  moments = 4,
}: StoryScreenViewsOptions) => {
  const views = new Map<string, StoryZeroView>();
  const live = liveStoryViews({ scenario: sources });
  const screen = screenView({ sources, moments });

  return (queryName: string | undefined, args: unknown): StoryZeroView => {
    if (reads === "loading") return { current: undefined, details: UNKNOWN };
    if (reads === "error") return { current: undefined, details: ERRORED };
    if (queryName !== undefined && LIVE_QUERIES.has(queryName)) return live(queryName, args);

    const key = JSON.stringify([queryName, args]);
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = screen(queryName, args);

    views.set(key, view);

    return view;
  };
};

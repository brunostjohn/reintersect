// i18n-ignore-file: storybook fixtures standing in for a story's guidance lines and their authors
import type { StoryGuidanceRow } from "@reintersect/zero";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { Array, Match, Option, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import {
  SCREEN_CIRCLE_GATE,
  SCREEN_STORY_ID,
} from "$lib/components/stories/page/storyScreenFixtures";
import { STORY_NOW, STORY_VIEWER_ID, storyPerson } from "$lib/components/stories/storiesFixtures";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

export type StoryGuidanceReads = "loading" | "error" | "empty" | ReadonlyArray<StoryGuidanceRow>;

interface GuidanceRowFixture extends Partial<Omit<StoryGuidanceRow, "id" | "text">> {
  readonly id: string;
  readonly text: string;
}

const HOUR_MS = 3_600_000;

const TypersArgs = Schema.Struct({ typers: Schema.Array(Schema.String) });

const PersonArgs = Schema.Struct({ memberId: Schema.String });

const VIEWER = {
  id: STORY_VIEWER_ID,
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

export const guidanceRow = ({ id, text, ...overrides }: GuidanceRowFixture) =>
  ({
    id,
    storyId: SCREEN_STORY_ID,
    organizationId: STORY_ZERO_SESSION.orgId,
    gateKind: "story",
    gateKey: "story",
    gateTeamId: null,
    gateAgentConversationId: null,
    gatePairAId: null,
    gatePairBId: null,
    gateMemberId: null,
    kind: "instruction",
    text,
    authorKind: "agent",
    authorMemberId: null,
    steerIds: [],
    assertedAt: null,
    status: "active",
    retiredReason: null,
    editedAt: null,
    editedByMemberId: null,
    createdAt: STORY_NOW - 72 * HOUR_MS,
    updatedAt: STORY_NOW - 72 * HOUR_MS,
    ...overrides,
  }) satisfies StoryGuidanceRow;

const designGate = {
  gateKind: "circle",
  gateKey: SCREEN_CIRCLE_GATE,
  gateTeamId: "team-design",
} as const;

export const GUIDANCE_LINES = [
  guidanceRow({
    id: "guidance-lead",
    text: "Lead with what changed this week, then what's still open.",
  }),
  guidanceRow({
    id: "guidance-testflight",
    kind: "preference",
    text: "Call the iOS release the TestFlight build, not the beta.",
  }),
  guidanceRow({
    id: "guidance-android",
    kind: "fact",
    text: "Android ships two weeks after iOS, not on the same day.",
    authorKind: "person",
    authorMemberId: "member-grace",
    editedByMemberId: "member-grace",
    editedAt: STORY_NOW - 20 * HOUR_MS,
  }),
  guidanceRow({
    id: "guidance-pricing",
    text: "Keep the pricing talk out of Now until finance signs off.",
    authorKind: "person",
    authorMemberId: STORY_VIEWER_ID,
    editedByMemberId: STORY_VIEWER_ID,
    editedAt: STORY_NOW - 2 * HOUR_MS,
  }),
  guidanceRow({
    id: "guidance-owners",
    kind: "fact",
    text: "Kai owns the release checklist. Mira owns the App Store listing.",
    authorKind: "person",
    authorMemberId: "member-kai",
    editedByMemberId: "member-mira",
    editedAt: STORY_NOW - 5 * HOUR_MS,
  }),
  guidanceRow({
    id: "guidance-design-outcome",
    kind: "preference",
    text: "Mention design reviews by their outcome, not by who pushed back.",
    ...designGate,
  }),
  guidanceRow({
    id: "guidance-design-empty",
    text: "Credit the empty-state work to Design.",
    authorKind: "person",
    authorMemberId: "member-theo",
    editedByMemberId: "member-theo",
    ...designGate,
  }),
];

const LONG_TEXT =
  "Write every update so someone back from a week away can follow it: say what was decided, who decided it, what changed in the plan because of it, and what the team still needs from anyone outside the project before the next release date.";

export const GUIDANCE_NEAR_LIMIT = Array.makeBy(5, (index) =>
  guidanceRow({
    id: `guidance-long-${index}`,
    kind: index % 2 === 0 ? "instruction" : "preference",
    text: LONG_TEXT,
    createdAt: STORY_NOW - (10 - index) * HOUR_MS,
  }),
);

const SHORT_LINES = [
  "Lead with what changed this week.",
  "Say who owns each open item.",
  "Keep Now to three sentences.",
  "Call it the TestFlight build.",
  "Name the release date once.",
  "Link the Decision, don't retell it.",
  "Skip the standup chatter.",
  "Mention Android after iOS.",
  "Credit Design for the empty states.",
  "Keep pricing out of Now.",
  "Quote the customer, not the summary.",
  "Close with what's still open.",
];

export const GUIDANCE_FULL = Array.map(SHORT_LINES, (text, index) =>
  guidanceRow({
    id: `guidance-full-${index}`,
    kind: index % 3 === 2 ? "fact" : "instruction",
    text,
    createdAt: STORY_NOW - (20 - index) * HOUR_MS,
  }),
);

export const GUIDANCE_NEW_LINE = "Write dates as weekdays, like Friday, not as numbers.";

const settled = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const personOf = (memberId: string) =>
  memberId === STORY_VIEWER_ID ? VIEWER : storyPerson(memberId);

const guidanceView = (reads: StoryGuidanceReads) =>
  Match.value(reads).pipe(
    Match.when("loading", (): StoryZeroView => ({ current: [], details: UNKNOWN })),
    Match.when("error", (): StoryZeroView => ({ current: [], details: ERRORED })),
    Match.when("empty", () => settled([])),
    Match.orElse((rows) => settled(rows)),
  );

export const storyGuidanceViews = (reads: () => StoryGuidanceReads) => {
  const views = new Map<string, StoryZeroView>();

  const remember = (key: string, build: () => StoryZeroView) => {
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = build();
    views.set(key, view);

    return view;
  };

  return (queryName: string | undefined, args: unknown): StoryZeroView => {
    if (queryName === "stories.guidance") return guidanceView(reads());
    if (queryName === "people.typersMembers") {
      return remember(JSON.stringify(args), () =>
        settled(
          Option.match(Schema.decodeUnknownOption(TypersArgs)(args), {
            onNone: () => [],
            onSome: ({ typers }) =>
              Array.filterMap(typers, (id) => Option.fromNullable(personOf(id))),
          }),
        ),
      );
    }
    if (queryName === "people.person") {
      return remember(JSON.stringify(args), () =>
        settled(
          Option.getOrUndefined(
            Option.map(Schema.decodeUnknownOption(PersonArgs)(args), ({ memberId }) =>
              personOf(memberId),
            ),
          ),
        ),
      );
    }

    return settled(undefined);
  };
};

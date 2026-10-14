// i18n-ignore-file: story fixtures standing in for a launch-week circle's conversations

import type { CircleStatusIcon } from "@reintersect/effect/schema";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { PaneDecision } from "$lib/components/circleChat/pane/paneRows";
import type { ConversationCard } from "$lib/components/circleChat/types";
import { Array, Option, pipe, Record, Schema, String } from "effect";
import { COMPLETE, UNKNOWN } from "$lib/components/agents/storyZero";
import { boardItem } from "$lib/components/circleChat/board/boardColumns";
import {
  launchWeekCards,
  STORY_LONG_STATUS,
  STORY_STATUSES,
  STORY_VIEWER_MEMBER_ID,
} from "$lib/components/circleChat/board/boardStoryFixtures";

export const CORRECTIONS_TEAM = { id: "team-launch", slug: "launch" } as const;

export const CORRECTIONS_VIEWER = STORY_VIEWER_MEMBER_ID;

export type PaneStoryCard = "doing" | "decided" | "longStatus";

const STATUS_ICONS: Record<string, CircleStatusIcon> = {
  "status-needs-spec": "pen-line",
  "status-legal": "scale",
  "status-review": "eye",
  "status-shipping": "rocket",
  "status-procurement": "scale",
};

const withStatusIcon = <Status extends { readonly id: string }>(status: Status) => ({
  ...status,
  icon: Option.getOrNull(Record.get(STATUS_ICONS, status.id)),
});

const STATUS_ROWS = Array.map(Record.values(STORY_STATUSES), withStatusIcon);

const LONG_STATUS = withStatusIcon(STORY_LONG_STATUS);

const LONG_STATUS_ROWS = [...STATUS_ROWS, LONG_STATUS];

const LONG_STATUS_POST_ID = "post-hexclave-sso";

const CONVERSATIONS = Array.map(launchWeekCards({ statuses: true }), (row) => ({
  ...row,
  circleStatus: row.circleStatus && withStatusIcon(row.circleStatus),
}));

const LONG_STATUS_CONVERSATIONS = Array.map(CONVERSATIONS, (row) =>
  row.id === LONG_STATUS_POST_ID
    ? { ...row, circleStatusId: LONG_STATUS.id, circleStatus: LONG_STATUS }
    : row,
);

const CONTEXT = { viewerId: CORRECTIONS_VIEWER, teamSlug: CORRECTIONS_TEAM.slug };

const cardFor = (postId: string, rows = CONVERSATIONS): ConversationCard =>
  pipe(
    Array.findFirst(rows, (row) => row.id === postId),
    Option.map((row) => boardItem(row, CONTEXT).card),
    Option.getOrThrow,
  );

export const PANE_CARDS = {
  doing: cardFor("post-saml"),
  decided: cardFor("post-designer"),
  longStatus: cardFor(LONG_STATUS_POST_ID, LONG_STATUS_CONVERSATIONS),
} satisfies { readonly [Card in PaneStoryCard]: ConversationCard };

export const PANE_DECISIONS = {
  doing: null,
  decided: { id: "decision-designer", title: "Hire a second product designer in Q4" },
  longStatus: null,
} satisfies { readonly [Card in PaneStoryCard]: PaneDecision | null };

const SearchArgs = Schema.Struct({ search: Schema.optional(Schema.String) });

const searchOf = (args: unknown) =>
  pipe(
    Schema.decodeUnknownOption(SearchArgs)(args),
    Option.flatMap(({ search }) => Option.fromNullable(search)),
    Option.map(String.toLowerCase),
  );

const matching = (args: unknown) =>
  Option.match(searchOf(args), {
    onNone: () => CONVERSATIONS,
    onSome: (search) =>
      Array.filter(CONVERSATIONS, (row) => String.toLowerCase(row.titleText).includes(search)),
  });

const view = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

export const correctionsView = (queryName: string | undefined, args: unknown): StoryZeroView => {
  if (queryName === "circleChat.conversations") return view(matching(args));
  if (queryName === "circleChat.statuses") return view(STATUS_ROWS);

  return view(undefined);
};

export const correctionsLongStatusView = (
  queryName: string | undefined,
  args: unknown,
): StoryZeroView =>
  queryName === "circleChat.statuses" ? view(LONG_STATUS_ROWS) : correctionsView(queryName, args);

export const correctionsReplicaView = (
  queryName: string | undefined,
  args: unknown,
): StoryZeroView =>
  queryName === "circleChat.conversations"
    ? { current: Array.drop(matching(args), 1), details: UNKNOWN }
    : correctionsView(queryName, args);

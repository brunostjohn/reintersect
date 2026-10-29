// i18n-ignore-file: storybook fixtures for promise and move request items in Activity

import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ActivityItemSource } from "./activityEntry";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Predicate } from "effect";
import { STORY_NOW, STORY_VIEWER } from "$lib/components/circleChat/pane/paneStorySpecs";
import {
  circleRow,
  FAILED,
  LOADING_ONE,
  STORY_STREAM,
  view,
} from "$lib/components/circleChat/pane/paneStoryViews";

const NOW = Date.now();

const HOUR = 3_600_000;

const DAY = 24 * HOUR;

const person = (id: string, firstName: string, lastName: string) => ({
  id,
  user: { firstName, lastName, image: null },
});

type StoryPerson = ReturnType<typeof person>;

const KAI = person(STORY_VIEWER, "Kai", "Lindqvist");

const FABIA = person("member-fabia", "Fabia", "Brennan");

const THEO = person("member-theo", "Theo", "Walsh");

const CIRCLE = {
  id: circleRow.id,
  name: circleRow.name,
  emoji: circleRow.emoji,
  slug: circleRow.slug,
  kind: circleRow.kind,
};

export const PROMISE_OPEN_ID = "activity-promise-open";

export const PROMISE_OVERDUE_ID = "activity-promise-overdue";

export const PROMISE_DONE_ID = "activity-promise-done";

export const PROMISE_REINTERSECT_ID = "activity-promise-reintersect";

export const PROMISE_NO_LINK_ID = "activity-promise-no-link";

export const PROMISE_UNLINKED_ID = "activity-promise-unlinked";

export const PROMISE_LOADING_ID = "activity-promise-loading";

export const PROMISE_THEIRS_ID = "activity-promise-theirs";

export const PROMISE_PROBABLE_ID = "activity-promise-probable";

export const PROMISE_FOLLOW_UP_ID = "activity-promise-follow-up";

export const MOVE_REQUEST_ID = "activity-move-request";

export const MOVE_MOVED_ID = "activity-move-moved";

export const MOVE_LOADING_ID = "activity-move-loading";

export const MOVE_FAILED_ID = "activity-move-failed";

export const MOVE_MISSING_ID = "activity-move-missing";

export const MOVE_DELETED_ID = "activity-move-deleted";

export const MOVE_PARTIAL_ID = "activity-move-partial";

export const MOVE_EMPTY_ID = "activity-move-empty";

export const PROMISE_OPEN_HREF = "/people/member-fabia#message-dm-pricing-copy";

export const PROMISE_LOADING_TITLE = "Draft the scorecard for the design lead loop";

export const MOVE_REQUEST_TITLE = "Postgres pool sizing for the digest workers";

export const STORY_MENTION_ID = "activity-story-mention";

export const STORY_UPDATED_ID = "activity-story-updated";

export const STORY_MENTION_STORY_ID = "story-pricing-relaunch";

export const STORY_UPDATED_STORY_ID = "story-sdk-release";

export const STORY_MENTION_TITLE = "Pricing page relaunch";

export const STORY_UPDATED_TITLE = "SDK 0.9 release and the partner rollout";

export const STORY_MENTION_ACTOR = FABIA.user.firstName;

interface StoryItemSpec {
  readonly id: string;
  readonly storyId: string;
  readonly title: string;
  readonly titleByMachine: boolean;
  readonly reason: "mentioned" | "storyUpdated";
  readonly reasonActor: StoryPerson | null;
  readonly at: number;
}

const storyItem = ({
  id,
  storyId,
  title,
  titleByMachine,
  reason,
  reasonActor,
  at,
}: StoryItemSpec): ActivityItemSource => ({
  id,
  subjectKind: "story",
  subjectId: storyId,
  hasOpenRequest: reason === "mentioned",
  reason,
  postId: null,
  title,
  titleByMachine,
  primaryVerb: null,
  target: null,
  unread: true,
  lastEventAt: at,
  reasonActor,
  circle: null,
  card: null,
});

const SLOW_PROMISE_ID = "promise-scorecard";

interface PromiseSpec {
  readonly id: string;
  readonly text: string;
  readonly dueAt: number | null;
  readonly source: "dm" | "circleChat" | "call";
  readonly to: ReadonlyArray<StoryPerson>;
  readonly place?: Readonly<Record<string, unknown>>;
  readonly closed?: Readonly<Record<string, unknown>>;
  readonly probable?: boolean;
}

const promiseRow = ({
  id,
  text,
  dueAt,
  source,
  to,
  place = {},
  closed = {},
  probable = false,
}: PromiseSpec) => ({
  id,
  organizationId: "organization-story",
  ownerMemberId: KAI.id,
  owner: KAI,
  text,
  probable,
  dueAt,
  source,
  sourceKey: id,
  dmMessageId: null,
  chatMessageId: null,
  callId: null,
  teamId: null,
  team: undefined,
  postId: null,
  pairMemberAId: null,
  pairMemberBId: null,
  status: "open",
  statusChangedAt: null,
  statusChangedById: null,
  closedEvidenceSource: null,
  closedEvidenceMessageId: null,
  closedKind: null,
  movedFromDueAt: null,
  movedAt: null,
  createdAt: NOW - 3 * DAY,
  counterparts: to.map((counterpart) => ({
    id: `${id}-${counterpart.id}`,
    promiseId: id,
    memberId: counterpart.id,
    member: counterpart,
  })),
  ...place,
  ...closed,
});

const DM_WITH_FABIA = {
  pairMemberAId: KAI.id,
  pairMemberBId: FABIA.id,
};

const PROMISES = [
  promiseRow({
    id: "promise-unlinked",
    text: "Share the offsite budget with Fabia",
    dueAt: NOW + 2 * DAY,
    source: "dm",
    to: [FABIA],
    place: { ...DM_WITH_FABIA },
  }),
  promiseRow({
    id: "promise-pricing-copy",
    text: "Send Fabia the pricing page copy before the launch review",
    dueAt: NOW + DAY,
    source: "dm",
    to: [FABIA],
    place: { ...DM_WITH_FABIA, dmMessageId: "dm-pricing-copy" },
  }),
  promiseRow({
    id: "promise-sdk-changelog",
    text: "Write the SDK 0.9 changelog and post it in Backend",
    dueAt: NOW - 2 * DAY,
    source: "circleChat",
    to: [THEO],
    place: {
      chatMessageId: STORY_STREAM[6]?.messageId ?? null,
      teamId: CIRCLE.id,
      team: CIRCLE,
    },
  }),
  promiseRow({
    id: "promise-design-crit",
    text: "Book the big room for Thursday's design crit",
    dueAt: NOW - HOUR,
    source: "dm",
    to: [FABIA],
    place: { ...DM_WITH_FABIA, dmMessageId: "dm-design-crit" },
    closed: { status: "done", statusChangedAt: NOW - HOUR, statusChangedById: KAI.id },
  }),
  promiseRow({
    id: "promise-board-deck",
    text: "Share the Q3 board deck with Fabia if the numbers land",
    dueAt: NOW - DAY,
    source: "dm",
    to: [FABIA],
    place: { ...DM_WITH_FABIA, dmMessageId: "dm-board-deck" },
    closed: {
      status: "dropped",
      statusChangedAt: NOW - 3 * HOUR,
      statusChangedById: CIRCLE_AGENT_ACTOR_ID,
      closedEvidenceSource: "dm",
      closedEvidenceMessageId: "dm-numbers-slipped",
      closedKind: "conditional",
    },
  }),
  promiseRow({
    id: "promise-bramble",
    text: "Follow up with Bramble about the per-key rate limits",
    dueAt: NOW + 3 * DAY,
    source: "call",
    to: [THEO],
    place: { callId: "call-bramble", teamId: "circle-partners", postId: "post-bramble" },
  }),
  promiseRow({
    id: "promise-partner-deck",
    text: "Send Theo the partner intro deck after the sync",
    dueAt: NOW + 2 * DAY,
    source: "call",
    to: [THEO],
    place: { callId: "call-partner-sync", teamId: CIRCLE.id, team: CIRCLE, postId: "post-sync" },
    probable: true,
  }),
  promiseRow({
    id: "promise-theo-bramble-quota",
    text: "Send Bramble the new quota numbers",
    dueAt: NOW - DAY,
    source: "call",
    to: [KAI],
    place: {
      ownerMemberId: THEO.id,
      owner: THEO,
      callId: "call-bramble",
      teamId: "circle-partners",
      team: { slug: "partners" },
      postId: "post-bramble",
    },
  }),
];

const promiseItem = (
  id: string,
  subjectId: string,
  reason: "promiseDue" | "promiseOverdue",
): ActivityItemSource => ({
  id,
  subjectKind: "promise",
  subjectId,
  hasOpenRequest: true,
  reason,
  postId: null,
  title: PROMISES.find((promise) => promise.id === subjectId)?.text ?? PROMISE_LOADING_TITLE,
  titleByMachine: false,
  primaryVerb: "markDone",
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - HOUR,
  reasonActor: null,
  circle: null,
  card: null,
});

export const SUBJECT_NEEDS_YOU: ReadonlyArray<ActivityItemSource> = [
  promiseItem(PROMISE_OPEN_ID, "promise-pricing-copy", "promiseDue"),
  promiseItem(PROMISE_OVERDUE_ID, "promise-sdk-changelog", "promiseOverdue"),
  promiseItem(PROMISE_DONE_ID, "promise-design-crit", "promiseDue"),
  promiseItem(PROMISE_REINTERSECT_ID, "promise-board-deck", "promiseOverdue"),
  promiseItem(PROMISE_NO_LINK_ID, "promise-bramble", "promiseDue"),
  promiseItem(PROMISE_PROBABLE_ID, "promise-partner-deck", "promiseDue"),
  promiseItem(PROMISE_UNLINKED_ID, "promise-unlinked", "promiseDue"),
  promiseItem(PROMISE_LOADING_ID, SLOW_PROMISE_ID, "promiseDue"),
  {
    id: MOVE_REQUEST_ID,
    subjectKind: "moveRequest",
    subjectId: "move-request-pool",
    hasOpenRequest: true,
    reason: "moveRequested",
    postId: null,
    title: "",
    titleByMachine: false,
    primaryVerb: "approve",
    target: null,
    unread: true,
    lastEventAt: STORY_NOW - 2 * HOUR,
    reasonActor: FABIA,
    circle: null,
    card: null,
  },
  storyItem({
    id: STORY_MENTION_ID,
    storyId: STORY_MENTION_STORY_ID,
    title: STORY_MENTION_TITLE,
    titleByMachine: false,
    reason: "mentioned",
    reasonActor: FABIA,
    at: STORY_NOW - 3 * HOUR,
  }),
];

export const SUBJECT_FOLLOW_UP: ActivityItemSource = {
  id: PROMISE_FOLLOW_UP_ID,
  subjectKind: "promise",
  subjectId: "promise-theo-bramble-quota",
  hasOpenRequest: true,
  reason: "promiseTheirs",
  postId: null,
  title: "Send Bramble the new quota numbers",
  titleByMachine: false,
  primaryVerb: "nudge",
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - 6 * HOUR,
  reasonActor: THEO,
  circle: null,
  card: null,
};

export const SUBJECT_WORTH_KNOWING: ReadonlyArray<ActivityItemSource> = [
  {
    id: PROMISE_THEIRS_ID,
    subjectKind: "promise",
    subjectId: "memory-theo-importer-recap",
    hasOpenRequest: false,
    reason: "promiseTheirs",
    postId: null,
    title: "Send the importer launch recap to the partners",
    titleByMachine: false,
    primaryVerb: "nudge",
    target: null,
    unread: true,
    lastEventAt: STORY_NOW - 4 * HOUR,
    reasonActor: THEO,
    circle: null,
    card: null,
  },
  storyItem({
    id: STORY_UPDATED_ID,
    storyId: STORY_UPDATED_STORY_ID,
    title: STORY_UPDATED_TITLE,
    titleByMachine: true,
    reason: "storyUpdated",
    reasonActor: null,
    at: STORY_NOW - 5 * HOUR,
  }),
];

const idOf = (args: unknown) =>
  Predicate.isRecord(args) && typeof args.id === "string" ? args.id : undefined;

const MOVE_REQUEST = {
  id: "move-request-pool",
  title: MOVE_REQUEST_TITLE,
  status: "pending",
  team: CIRCLE,
  requester: FABIA,
  requesterMemberId: FABIA.id,
  partnerMemberId: KAI.id,
  messageIds: ["dm-pool-1", "dm-pool-2", "dm-pool-3"],
  preview: [
    {
      messageId: "dm-pool-1",
      authorMemberId: FABIA.id,
      createdAt: STORY_NOW - 3 * HOUR,
      text: "The digest workers keep exhausting the pool around 9am.",
    },
    {
      messageId: "dm-pool-2",
      authorMemberId: KAI.id,
      createdAt: STORY_NOW - 3 * HOUR + 60_000,
      text: "Could we size it per worker instead of per host?",
    },
    {
      messageId: "dm-pool-3",
      authorMemberId: FABIA.id,
      createdAt: STORY_NOW - 3 * HOUR + 120_000,
      text: "Let's take it to Backend so Theo sees it.",
    },
  ],
};

const MOVE_REQUESTS = new Map([
  [MOVE_REQUEST.id, MOVE_REQUEST],
  ["move-request-moved", { ...MOVE_REQUEST, id: "move-request-moved", status: "approved" }],
  [
    "move-request-deleted",
    { ...MOVE_REQUEST, id: "move-request-deleted", messageIds: ["dm-gone"], preview: [] },
  ],
  [
    "move-request-partial",
    {
      ...MOVE_REQUEST,
      id: "move-request-partial",
      messageIds: ["dm-pool-1", "dm-pool-gone"],
      preview: [
        ...MOVE_REQUEST.preview.slice(0, 1),
        {
          messageId: "dm-pool-gone",
          authorMemberId: KAI.id,
          createdAt: STORY_NOW - 3 * HOUR + 60_000,
          text: "Happy to, if Theo agrees the pool is the problem.",
        },
      ],
    },
  ],
  [
    "move-request-empty",
    { ...MOVE_REQUEST, id: "move-request-empty", messageIds: [], preview: [] },
  ],
]);

const moveItem = (id: string, subjectId: string): ActivityItemSource => ({
  id,
  subjectKind: "moveRequest",
  subjectId,
  hasOpenRequest: subjectId !== "move-request-moved",
  reason: "moveRequested",
  postId: null,
  title: MOVE_REQUEST_TITLE,
  titleByMachine: false,
  primaryVerb: "approve",
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - 5 * HOUR,
  reasonActor: FABIA,
  circle: null,
  card: null,
});

export const MOVE_ROWS: ReadonlyArray<ActivityItemSource> = [
  moveItem(MOVE_MOVED_ID, "move-request-moved"),
  moveItem(MOVE_LOADING_ID, "move-request-slow"),
  moveItem(MOVE_FAILED_ID, "move-request-broken"),
  moveItem(MOVE_MISSING_ID, "move-request-gone"),
  moveItem(MOVE_DELETED_ID, "move-request-deleted"),
  moveItem(MOVE_PARTIAL_ID, "move-request-partial"),
  moveItem(MOVE_EMPTY_ID, "move-request-empty"),
];

const moveView = (id: string | undefined) => {
  if (id === "move-request-slow") return LOADING_ONE;
  if (id === "move-request-broken") return FAILED;

  return view(MOVE_REQUESTS.get(id ?? ""));
};

export const SUBJECT_VIEWS: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
  "dmExtras.promise": (args) =>
    idOf(args) === SLOW_PROMISE_ID
      ? LOADING_ONE
      : view(PROMISES.find((promise) => promise.id === idOf(args))),
  "dmExtras.moveRequest": (args) => moveView(idOf(args)),
};

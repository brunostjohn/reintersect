// i18n-ignore-file: storybook fixtures for promise and move request items in Activity

import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ActivityItemSource } from "./activityEntry";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Predicate } from "effect";
import { STORY_NOW, STORY_VIEWER } from "$lib/components/circleChat/pane/paneStorySpecs";
import { circleRow, LOADING_ONE, view } from "$lib/components/circleChat/pane/paneStoryViews";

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

export const PROMISE_LOADING_ID = "activity-promise-loading";

export const PROMISE_THEIRS_ID = "activity-promise-theirs";

export const PROMISE_PROBABLE_ID = "activity-promise-probable";

export const MOVE_REQUEST_ID = "activity-move-request";

export const PROMISE_OPEN_HREF = "/people/member-fabia#message-dm-pricing-copy";

export const PROMISE_LOADING_TITLE = "Draft the scorecard for the design lead loop";

export const MOVE_REQUEST_TITLE = "Postgres pool sizing for the digest workers";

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
    place: { chatMessageId: "launch.w030", teamId: CIRCLE.id, team: CIRCLE },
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
];

const promiseItem = (
  id: string,
  subjectId: string,
  reason: "promiseDue" | "promiseOverdue",
): ActivityItemSource => ({
  id,
  subjectKind: "promise",
  subjectId,
  tier: "needsYou",
  reason,
  postId: null,
  title: PROMISES.find((promise) => promise.id === subjectId)?.text ?? PROMISE_LOADING_TITLE,
  titleByMachine: false,
  primaryVerb: "markDone",
  target: null,
  state: "new",
  newCount: 1,
  urgency: 0,
  reasonAt: STORY_NOW - HOUR,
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
  promiseItem(PROMISE_LOADING_ID, SLOW_PROMISE_ID, "promiseDue"),
  {
    id: MOVE_REQUEST_ID,
    subjectKind: "moveRequest",
    subjectId: "move-request-pool",
    tier: "needsYou",
    reason: "moveRequested",
    postId: null,
    title: "",
    titleByMachine: false,
    primaryVerb: "approve",
    target: null,
    state: "new",
    newCount: 1,
    urgency: 0,
    reasonAt: STORY_NOW - 2 * HOUR,
    lastEventAt: STORY_NOW - 2 * HOUR,
    reasonActor: FABIA,
    circle: null,
    card: null,
  },
];

export const SUBJECT_WORTH_KNOWING: ReadonlyArray<ActivityItemSource> = [
  {
    id: PROMISE_THEIRS_ID,
    subjectKind: "promise",
    subjectId: "memory-theo-importer-recap",
    tier: "worthKnowing",
    reason: "promiseTheirs",
    postId: null,
    title: "Send the importer launch recap to the partners",
    titleByMachine: false,
    primaryVerb: "nudge",
    target: null,
    state: "new",
    newCount: 1,
    urgency: 0,
    reasonAt: STORY_NOW - 4 * HOUR,
    lastEventAt: STORY_NOW - 4 * HOUR,
    reasonActor: THEO,
    circle: null,
    card: null,
  },
];

const idOf = (args: unknown) =>
  Predicate.isRecord(args) && typeof args.id === "string" ? args.id : undefined;

const MOVE_REQUEST = {
  id: "move-request-pool",
  title: MOVE_REQUEST_TITLE,
  status: "pending",
  team: CIRCLE,
  requester: FABIA,
};

export const SUBJECT_VIEWS: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
  "dmExtras.promise": (args) =>
    idOf(args) === SLOW_PROMISE_ID
      ? LOADING_ONE
      : view(PROMISES.find((promise) => promise.id === idOf(args))),
  "dmExtras.moveRequest": (args) => view(idOf(args) === MOVE_REQUEST.id ? MOVE_REQUEST : undefined),
};

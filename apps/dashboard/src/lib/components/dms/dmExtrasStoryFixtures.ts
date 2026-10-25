// i18n-ignore-file: story fixture content standing in for direct messages
import type {
  DmFollowUpsResult,
  DmMoveRequestsResult,
  DmPairStateResult,
  DmPromisesResult,
  DmSharedCircleRow,
} from "@reintersect/zero";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { MovePreviewLine } from "$lib/components/dms/move/moveRequests";
import type { DmStoryMessage, DmStoryPerson } from "./dmStoryFixtures";
import { dmPairOf, followUpId } from "@reintersect/zero/mutations";
import { Array, Duration, Option, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { contentText } from "$lib/components/circleChat/rowContent";
import { memberAuthor } from "$lib/components/circleChat/rowLabels";
import { presenceFixture } from "$lib/story/turnStateFixtures";
import { DM_STORY_NOW, DM_STORY_PARTNER, DM_STORY_VIEWER, dmStoryMessage } from "./dmStoryFixtures";

type PromiseRow = DmPromisesResult[number];

type MemberRow = NonNullable<PromiseRow["owner"]>;

type UserRow = NonNullable<MemberRow["user"]>;

type MoveRequestRow = DmMoveRequestsResult[number];

type TeamRow = NonNullable<MoveRequestRow["team"]>;

type FollowUpRow = DmFollowUpsResult[number];

type PairStateRow = NonNullable<DmPairStateResult>;

export type DmExtrasScenario =
  | "promises"
  | "followUps"
  | "moveIncoming"
  | "moveWaiting"
  | "moveMoved"
  | "moveDeclined"
  | "moveUnavailable"
  | "agreed"
  | "agreedWithoutStatement"
  | "promiseRedated"
  | "everything";

export type DmCirclesState = "ready" | "one" | "none" | "loading" | "error";

const ORG = "organization-story";

const MINUTE = Duration.toMillis(Duration.minutes(1));

const HOUR = Duration.toMillis(Duration.hours(1));

const DAY = Duration.toMillis(Duration.days(1));

const EMPTY_DOCUMENT = { type: "doc", content: [] };

const PAIR = dmPairOf(DM_STORY_VIEWER.id, DM_STORY_PARTNER.id);

const user = ({ id, user: { firstName, lastName } }: DmStoryPerson): UserRow => ({
  id: `user-${id}`,
  name: `${firstName} ${lastName}`,
  email: `${firstName.toLowerCase()}@example.com`,
  emailVerified: true,
  image: null,
  imageTransformedAt: null,
  createdAt: DM_STORY_NOW - 90 * DAY,
  updatedAt: DM_STORY_NOW - 90 * DAY,
  stripeCustomerId: null,
  role: null,
  banned: null,
  banReason: null,
  banExpires: null,
  twoFactorEnabled: null,
  normalizedEmail: null,
  firstName,
  lastName,
  productsUsed: [],
});

export const dmStoryMember = (person: DmStoryPerson): MemberRow => ({
  id: person.id,
  organizationId: ORG,
  userId: `user-${person.id}`,
  role: "member",
  subtitle: null,
  teamId: null,
  slug: null,
  timeZone: null,
  deactivated: false,
  agentInitiationsEnabled: true,
  setupChecklistDismissedAt: null,
  setupChecklistCompletedAt: null,
  setupSkippedItems: [],
  ...presenceFixture({ id: person.id }),
  dndCallsRing: true,
  sortName: `${person.user.firstName} ${person.user.lastName}`.toLowerCase(),
  createdAt: DM_STORY_NOW - 90 * DAY,
  updatedAt: DM_STORY_NOW - 90 * DAY,
  user: user(person),
});

const PARTNER = dmStoryMember(DM_STORY_PARTNER);

const VIEWER = dmStoryMember(DM_STORY_VIEWER);

interface TeamOptions {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly kind?: TeamRow["kind"];
}

const team = ({ id, name, emoji, kind = "chat" }: TeamOptions): TeamRow => ({
  id: `team-${id}`,
  name,
  createdAt: DM_STORY_NOW - 60 * DAY,
  emoji,
  slug: id,
  description: null,
  image: null,
  imageTransformedAt: null,
  visibility: "public",
  joinPolicy: "default",
  external: false,
  agentLevel: null,
  legacyPostCount: 12,
  legacyEventCount: 240,
  orgId: ORG,
  legacyLatestActivityId: null,
  kind,
  legacyLatestStreamEntryId: null,
});

const OFFSITE = team({ id: "offsite", name: "Offsite", emoji: "🏕️" });

const CIRCLES: ReadonlyArray<TeamRow> = [
  team({ id: "design", name: "Design", emoji: "🎨" }),
  team({ id: "handbook", name: "Handbook", emoji: "📚", kind: "posts" }),
  team({ id: "launch", name: "Launch", emoji: "🚀" }),
  OFFSITE,
  team({ id: "platform", name: "Platform and infrastructure reliability", emoji: "🧱" }),
];

const circle = (row: TeamRow): DmSharedCircleRow => ({
  ...row,
  connectPeer: undefined,
  teamMembers: [],
});

const SHARED_CIRCLES: Record<DmCirclesState, ReadonlyArray<DmSharedCircleRow>> = {
  ready: Array.map(CIRCLES, circle),
  one: [circle(OFFSITE)],
  none: [circle(team({ id: "handbook", name: "Handbook", emoji: "📚", kind: "posts" }))],
  loading: [],
  error: [],
};

const ago = (ms: number) => DM_STORY_NOW - ms;

const ASK = dmStoryMessage({
  id: "dm-x-ask",
  from: DM_STORY_PARTNER,
  at: ago(2 * DAY + 3 * HOUR),
  text: "Can we move the offsite to the 24th? The venue has the terrace free that week.",
});

const CONFIRM = dmStoryMessage({
  id: "dm-x-confirm",
  from: DM_STORY_VIEWER,
  at: ago(2 * DAY + 3 * HOUR - 4 * MINUTE),
  text: "Works for me. I'll confirm with the team by Monday.",
});

const CONTRACT = dmStoryMessage({
  id: "dm-x-contract",
  from: DM_STORY_PARTNER,
  at: ago(DAY + 2 * HOUR),
  text: "Great. I'll send the signed contract tomorrow.",
});

const CATERING = dmStoryMessage({
  id: "dm-x-catering",
  from: DM_STORY_PARTNER,
  at: ago(DAY + 2 * HOUR - MINUTE),
  text: "And I'll sort the catering quote.",
});

const BUDGET = dmStoryMessage({
  id: "dm-x-budget",
  from: DM_STORY_VIEWER,
  at: ago(DAY + HOUR),
  text: "I'll share the budget sheet so we can check the numbers.",
  reactions: [{ emoji: "👍", by: DM_STORY_PARTNER }],
});

const CATERER = dmStoryMessage({
  id: "dm-x-caterer",
  from: DM_STORY_VIEWER,
  at: ago(50 * MINUTE),
  text: "Did the caterer reply about the vegan menu?",
});

const DRIVE = dmStoryMessage({
  id: "dm-x-drive",
  from: DM_STORY_PARTNER,
  at: ago(12 * MINUTE),
  text: "Not yet. The venue's floor plan is in the drive, have a look when you can.",
});

const REDATE = dmStoryMessage({
  id: "dm-x-redate",
  from: DM_STORY_VIEWER,
  at: ago(30 * MINUTE),
  text: "Make that Wednesday for confirming with the team, half of them are out on Monday.",
});

export const DM_EXTRAS_LINES = { ASK, CONFIRM, CONTRACT, CATERING, BUDGET, CATERER, DRIVE, REDATE };

export const DM_EXTRAS_THREAD: ReadonlyArray<DmStoryMessage> = [
  ASK,
  CONFIRM,
  CONTRACT,
  CATERING,
  BUDGET,
  CATERER,
  DRIVE,
];

interface PromiseOptions {
  readonly id: string;
  readonly owner: MemberRow;
  readonly counterpart: MemberRow;
  readonly message: DmStoryMessage;
  readonly text: string;
  readonly dueAt: number | null;
}

export const dmStoryPromise = ({
  id,
  owner,
  counterpart,
  message,
  text,
  dueAt,
}: PromiseOptions): PromiseRow => ({
  id,
  organizationId: ORG,
  ownerMemberId: owner.id,
  text,
  dueAt,
  source: "dm",
  sourceKey: `dm:${id}`,
  dmMessageId: message.id,
  chatMessageId: null,
  callId: null,
  teamId: null,
  postId: null,
  pairMemberAId: PAIR.memberAId,
  pairMemberBId: PAIR.memberBId,
  status: "open",
  statusChangedAt: null,
  statusChangedById: null,
  closedEvidenceSource: null,
  closedEvidenceMessageId: null,
  closedKind: null,
  movedFromDueAt: null,
  movedAt: null,
  dueNotifiedAt: null,
  overdueNotifiedAt: null,
  confidence: 0.9,
  probable: false,
  extractorVersion: "story",
  createdAt: message.createdAt,
  updatedAt: message.createdAt,
  owner,
  counterparts: [
    {
      id: `${id}-counterpart`,
      promiseId: id,
      memberId: counterpart.id,
      createdAt: message.createdAt,
      member: counterpart,
    },
  ],
});

export const DM_STORY_PROMISES: ReadonlyArray<PromiseRow> = [
  dmStoryPromise({
    id: "promise-confirm",
    owner: VIEWER,
    counterpart: PARTNER,
    message: CONFIRM,
    text: "Confirm the new offsite date with the team",
    dueAt: DM_STORY_NOW + 3 * DAY,
  }),
  dmStoryPromise({
    id: "promise-contract",
    owner: PARTNER,
    counterpart: VIEWER,
    message: CONTRACT,
    text: "Send the signed venue contract",
    dueAt: DM_STORY_NOW + DAY,
  }),
  dmStoryPromise({
    id: "promise-catering",
    owner: PARTNER,
    counterpart: VIEWER,
    message: CATERING,
    text: "Sort the catering quote",
    dueAt: null,
  }),
  dmStoryPromise({
    id: "promise-budget",
    owner: VIEWER,
    counterpart: PARTNER,
    message: BUDGET,
    text: "Share the budget sheet",
    dueAt: DM_STORY_NOW - 2 * DAY,
  }),
];

const REDATED_PROMISES: ReadonlyArray<PromiseRow> = Array.map(DM_STORY_PROMISES, (row) =>
  row.id === "promise-confirm"
    ? {
        ...row,
        dmMessageId: REDATE.id,
        dueAt: DM_STORY_NOW + 5 * DAY,
        updatedAt: REDATE.createdAt,
      }
    : row,
);

interface FollowUpOptions {
  readonly message: DmStoryMessage;
  readonly kind: FollowUpRow["kind"];
  readonly dueAt: number;
}

const followUp = ({ message, kind, dueAt }: FollowUpOptions): FollowUpRow => ({
  id: followUpId(DM_STORY_VIEWER.id, message.id),
  organizationId: ORG,
  memberId: DM_STORY_VIEWER.id,
  kind,
  dmMessageId: message.id,
  chatMessageId: null,
  partnerMemberId: DM_STORY_PARTNER.id,
  teamId: null,
  dueAt,
  status: "pending",
  firedAt: null,
  closedAt: null,
  createdAt: message.createdAt,
  updatedAt: message.createdAt,
});

export const DM_STORY_FOLLOW_UPS: ReadonlyArray<FollowUpRow> = [
  followUp({ message: CATERER, kind: "noReplyBy", dueAt: DM_STORY_NOW + 18 * HOUR }),
  followUp({ message: ASK, kind: "remindMe", dueAt: DM_STORY_NOW + 3 * HOUR }),
];

const MOVED_MESSAGES = [ASK, CONFIRM, CONTRACT, CATERING];

interface MoveRequestOptions {
  readonly id: string;
  readonly requester: MemberRow;
  readonly partner: MemberRow;
  readonly status: MoveRequestRow["status"];
  readonly at: number;
}

const moveRequest = ({
  id,
  requester,
  partner,
  status,
  at,
}: MoveRequestOptions): MoveRequestRow => ({
  id,
  organizationId: ORG,
  requesterMemberId: requester.id,
  partnerMemberId: partner.id,
  teamId: OFFSITE.id,
  messageIds: Array.map(MOVED_MESSAGES, ({ id: messageId }) => messageId),
  title: "Move the offsite to the 24th",
  preview: Array.map(MOVED_MESSAGES, (message) => ({
    messageId: message.id,
    authorMemberId: message.fromMemberId,
    createdAt: message.createdAt,
    text: contentText(message.content),
  })),
  status,
  decidedAt: status === "pending" ? null : at + 6 * MINUTE,
  postId: status === "approved" ? "post-offsite-date" : null,
  linkMessageId: status === "approved" ? `${id}-link` : null,
  createdAt: at,
  updatedAt: at,
  team: OFFSITE,
  requester,
});

interface MoveRowOptions {
  readonly request: MoveRequestRow;
  readonly from: DmStoryPerson;
}

const moveRequestRow = ({ request, from }: MoveRowOptions): DmStoryMessage => ({
  ...dmStoryMessage({ id: `${request.id}-row`, from, at: request.createdAt }),
  kind: "system",
  content: EMPTY_DOCUMENT,
  systemData: {
    type: "moveRequest",
    moveRequestId: request.id,
    teamId: request.teamId,
    messageCount: request.messageIds.length,
  },
});

const moveLinkRow = ({ request, from }: MoveRowOptions): DmStoryMessage => ({
  ...dmStoryMessage({ id: `${request.id}-link`, from, at: request.createdAt + 6 * MINUTE }),
  kind: "moveLink",
  content: EMPTY_DOCUMENT,
  systemData: {
    type: "moveLink",
    moveRequestId: request.id,
    teamId: request.teamId,
    postId: "post-offsite-date",
    messageCount: request.messageIds.length,
  },
});

const MOVE_AT = ago(8 * MINUTE);

const INCOMING = moveRequest({
  id: "move-incoming",
  requester: PARTNER,
  partner: VIEWER,
  status: "pending",
  at: MOVE_AT,
});

const WAITING = moveRequest({
  id: "move-waiting",
  requester: VIEWER,
  partner: PARTNER,
  status: "pending",
  at: MOVE_AT,
});

const MOVED = moveRequest({
  id: "move-moved",
  requester: VIEWER,
  partner: PARTNER,
  status: "approved",
  at: MOVE_AT,
});

const DECLINED = moveRequest({
  id: "move-declined",
  requester: VIEWER,
  partner: PARTNER,
  status: "declined",
  at: MOVE_AT,
});

const EARLIER_MOVED = moveRequest({
  id: "move-earlier",
  requester: VIEWER,
  partner: PARTNER,
  status: "approved",
  at: ago(3 * HOUR),
});

const pairState = (statement: string | null): PairStateRow => ({
  id: "pair-state-story",
  organizationId: ORG,
  memberAId: PAIR.memberAId,
  memberBId: PAIR.memberBId,
  waitingOnMemberIds: [],
  waitingEvidenceMessageIds: [],
  waitingSince: null,
  agreedMessageId: ASK.id,
  agreedStatement: statement,
  agreedEvidenceMessageIds: [ASK.id, CONFIRM.id],
  agreedAt: CONFIRM.createdAt + 10 * MINUTE,
  agreedClearedAt: null,
  settledAskAt: null,
  settledHeardThroughAt: null,
  structuredAt: CONFIRM.createdAt + 10 * MINUTE,
  promisesThroughAt: null,
  promisesThroughId: null,
  revision: 1,
  createdAt: ASK.createdAt,
  updatedAt: CONFIRM.createdAt + 10 * MINUTE,
});

export interface DmExtrasStory {
  readonly messages: ReadonlyArray<DmStoryMessage>;
  readonly promises: ReadonlyArray<PromiseRow>;
  readonly closedPromises: ReadonlyArray<PromiseRow>;
  readonly followUps: ReadonlyArray<FollowUpRow>;
  readonly moveRequests: ReadonlyArray<MoveRequestRow>;
  readonly pairState: PairStateRow | undefined;
}

export const DM_EXTRAS_PLAIN: DmExtrasStory = {
  messages: DM_EXTRAS_THREAD,
  promises: [],
  closedPromises: [],
  followUps: [],
  moveRequests: [],
  pairState: undefined,
};

export const DM_EXTRAS_STORIES: Record<DmExtrasScenario, DmExtrasStory> = {
  promises: { ...DM_EXTRAS_PLAIN, promises: DM_STORY_PROMISES },
  followUps: { ...DM_EXTRAS_PLAIN, followUps: DM_STORY_FOLLOW_UPS },
  moveIncoming: {
    ...DM_EXTRAS_PLAIN,
    messages: [...DM_EXTRAS_THREAD, moveRequestRow({ request: INCOMING, from: DM_STORY_PARTNER })],
    moveRequests: [INCOMING],
  },
  moveWaiting: {
    ...DM_EXTRAS_PLAIN,
    messages: [...DM_EXTRAS_THREAD, moveRequestRow({ request: WAITING, from: DM_STORY_VIEWER })],
    moveRequests: [WAITING],
  },
  moveMoved: {
    ...DM_EXTRAS_PLAIN,
    messages: [
      ...DM_EXTRAS_THREAD,
      moveRequestRow({ request: MOVED, from: DM_STORY_VIEWER }),
      moveLinkRow({ request: MOVED, from: DM_STORY_PARTNER }),
    ],
    moveRequests: [MOVED],
  },
  moveDeclined: {
    ...DM_EXTRAS_PLAIN,
    messages: [...DM_EXTRAS_THREAD, moveRequestRow({ request: DECLINED, from: DM_STORY_VIEWER })],
    moveRequests: [DECLINED],
  },
  moveUnavailable: {
    ...DM_EXTRAS_PLAIN,
    messages: [...DM_EXTRAS_THREAD, moveRequestRow({ request: WAITING, from: DM_STORY_VIEWER })],
  },
  agreed: {
    ...DM_EXTRAS_PLAIN,
    pairState: pairState("Move the offsite to the 24th and keep the terrace."),
  },
  agreedWithoutStatement: { ...DM_EXTRAS_PLAIN, pairState: pairState(null) },
  promiseRedated: {
    ...DM_EXTRAS_PLAIN,
    messages: [...DM_EXTRAS_THREAD, REDATE],
    promises: REDATED_PROMISES,
  },
  everything: {
    messages: [
      ...DM_EXTRAS_THREAD,
      moveRequestRow({ request: EARLIER_MOVED, from: DM_STORY_VIEWER }),
      moveLinkRow({ request: EARLIER_MOVED, from: DM_STORY_PARTNER }),
      moveRequestRow({ request: INCOMING, from: DM_STORY_PARTNER }),
    ],
    promises: DM_STORY_PROMISES,
    closedPromises: [],
    followUps: DM_STORY_FOLLOW_UPS,
    moveRequests: [INCOMING, EARLIER_MOVED],
    pairState: pairState("Move the offsite to the 24th and keep the terrace."),
  },
};

const authorOf = (message: DmStoryMessage) =>
  memberAuthor(message.fromMember, {
    memberId: message.fromMemberId,
    viewerId: DM_STORY_VIEWER.id,
  });

const previewLineOf = (message: DmStoryMessage): MovePreviewLine => ({
  messageId: message.id,
  author: authorOf(message),
  at: message.createdAt,
  text: contentText(message.content),
});

const FLOOR_PLAN: MovePreviewLine = {
  messageId: "dm-x-floor-plan",
  author: authorOf(ASK),
  at: CATERING.createdAt + MINUTE,
  text: "",
};

export const DM_MOVE_PREVIEW: ReadonlyArray<MovePreviewLine> = [
  ...Array.map(MOVED_MESSAGES, previewLineOf),
  FLOOR_PLAN,
];

const LONG_LINE =
  "Following up on the offsite plan: the terrace holds forty, dinner moves to the long table, and the venue wants the final headcount a week ahead so the kitchen can order.";

export const DM_MOVE_LONG_PREVIEW: ReadonlyArray<MovePreviewLine> = Array.makeBy(24, (index) => ({
  messageId: `dm-long-${index}`,
  author: authorOf(index % 3 === 0 ? CONFIRM : ASK),
  at: ago(2 * DAY - index * 7 * MINUTE),
  text: index % 4 === 0 ? LONG_LINE : `Point ${index + 1} about the offsite plan`,
}));

const IdArgs = Schema.Struct({ id: Schema.String });

const decodeId = Schema.decodeUnknownOption(IdArgs);

export type DmExtrasLoad = "ready" | "loading" | "error";

const DETAILS: Record<DmExtrasLoad, StoryZeroView["details"]> = {
  ready: COMPLETE,
  loading: UNKNOWN,
  error: ERRORED,
};

export const dmCirclesView = (state: DmCirclesState): StoryZeroView => {
  if (state === "loading") return { current: [], details: UNKNOWN };
  if (state === "error") return { current: [], details: ERRORED };

  return { current: SHARED_CIRCLES[state], details: COMPLETE };
};

const reopened = (row: PromiseRow): PromiseRow => ({
  ...row,
  status: "open",
  statusChangedAt: null,
  statusChangedById: null,
  closedEvidenceSource: null,
  closedEvidenceMessageId: null,
  closedKind: null,
});

interface StoryPromiseRows {
  readonly promises: ReadonlyArray<PromiseRow>;
  readonly closedPromises: ReadonlyArray<PromiseRow>;
}

export const withReopenedStoryPromises = (
  { promises, closedPromises }: StoryPromiseRows,
  reopenedIds: ReadonlySet<string>,
): StoryPromiseRows => {
  const [stillClosed, undone] = Array.partition(closedPromises, ({ id }) => reopenedIds.has(id));

  return { promises: [...promises, ...Array.map(undone, reopened)], closedPromises: stillClosed };
};

interface DmExtrasViewOptions {
  readonly story: DmExtrasStory;
  readonly circles?: DmCirclesState;
  readonly load?: DmExtrasLoad;
  readonly reopenedIds?: ReadonlySet<string>;
}

const NOTHING_REOPENED: ReadonlySet<string> = new Set();

export const dmExtrasViewFor = ({
  story,
  circles = "ready",
  load = "ready",
  reopenedIds = NOTHING_REOPENED,
}: DmExtrasViewOptions) => {
  const shown = withReopenedStoryPromises(story, reopenedIds);
  const details = DETAILS[load];
  const many = (rows: ReadonlyArray<unknown>): StoryZeroView => ({
    current: load === "ready" ? rows : [],
    details,
  });
  const one = (row: unknown): StoryZeroView => ({
    current: load === "ready" ? row : undefined,
    details,
  });
  const views: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
    "dmExtras.pairPromises": () => many(shown.promises),
    "dmExtras.pairPromisesClosedByReintersect": () => many(shown.closedPromises),
    "dmExtras.pairFollowUps": () => many(story.followUps),
    "dmExtras.myFollowUps": () => many(story.followUps),
    "dmExtras.moveRequests": () => many(story.moveRequests),
    "dmExtras.moveRequest": (args) =>
      one(
        Option.getOrUndefined(
          Option.flatMap(decodeId(args), ({ id }) =>
            Array.findFirst(story.moveRequests, (request) => request.id === id),
          ),
        ),
      ),
    "dmExtras.pairState": () => one(story.pairState),
    "dmContext.sharedCircles": () => dmCirclesView(circles),
  };

  return (queryName: string | undefined, args: unknown) =>
    queryName === undefined ? undefined : views[queryName]?.(args);
};

interface CirclePromiseOptions {
  readonly id: string;
  readonly owner: DmStoryPerson;
  readonly counterpart?: DmStoryPerson;
  readonly messageId: string;
  readonly teamId: string;
  readonly text: string;
  readonly dueAt: number;
}

export const circleStoryPromise = ({
  id,
  owner,
  counterpart = DM_STORY_VIEWER,
  messageId,
  teamId,
  text,
  dueAt,
}: CirclePromiseOptions): PromiseRow => ({
  ...dmStoryPromise({
    id,
    owner: dmStoryMember(owner),
    counterpart: dmStoryMember(counterpart),
    message: ASK,
    text,
    dueAt,
  }),
  source: "circleChat",
  sourceKey: `circleChat:${id}`,
  dmMessageId: null,
  chatMessageId: messageId,
  teamId,
  pairMemberAId: null,
  pairMemberBId: null,
});

export const CIRCLE_STORY_KAI: DmStoryPerson = {
  id: "member-kai",
  user: { firstName: "Kai", lastName: "Brennan", image: null, imageTransformedAt: null },
};

export const CIRCLE_REDATE_MESSAGE_ID = "theo-redate";

interface CirclePromisesOptions {
  readonly teamId: string;
  readonly now: number;
  readonly redated?: boolean;
  readonly probable?: boolean;
}

export const circlePromisesViewFor = ({
  teamId,
  now,
  redated = false,
  probable = false,
}: CirclePromisesOptions) => {
  const promises = Array.map(
    [
      circleStoryPromise({
        id: "promise-rollback",
        owner: DM_STORY_VIEWER,
        messageId: redated ? CIRCLE_REDATE_MESSAGE_ID : "theo-follow",
        teamId,
        text: "Roll the sender name back if it's the culprit",
        dueAt: now + (redated ? 18 : 4) * HOUR,
      }),
      circleStoryPromise({
        id: "promise-discount",
        owner: CIRCLE_STORY_KAI,
        messageId: "kai-pricing",
        teamId,
        text: "Put the launch discount on the pricing page",
        dueAt: now + 4 * DAY,
      }),
    ],
    (row) => ({ ...row, probable }),
  );

  return (queryName: string | undefined): StoryZeroView => ({
    current: queryName === "dmExtras.circlePromises" ? promises : undefined,
    details: COMPLETE,
  });
};

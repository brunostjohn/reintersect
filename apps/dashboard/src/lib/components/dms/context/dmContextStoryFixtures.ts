// i18n-ignore-file: story fixture content standing in for what two people share
import type {
  DmJointDecisionRow,
  DmNextCallRow,
  DmPairMemoriesResult,
  DmPairStateResult,
  DmPromisesResult,
  DmSharedAgentChatRow,
  DmSharedCircleRow,
  DmWaitingConversationRow,
  PairExternalPromisesResult,
} from "@reintersect/zero";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { DmStoryMessage, DmStoryPerson } from "$lib/components/dms/dmStoryFixtures";
import { dmPairOf } from "@reintersect/zero/mutations";
import { Array, Duration } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { withReopenedStoryPromises } from "$lib/components/dms/dmExtrasStoryFixtures";
import {
  DM_STORY_NOW,
  DM_STORY_PARTNER,
  DM_STORY_THREAD,
  DM_STORY_VIEWER,
  dmStoryMessage,
  dmViewFor,
  textContent,
} from "$lib/components/dms/dmStoryFixtures";
import { storyPromiseClosedByReintersect } from "$lib/components/dms/promises/promiseRecheckStoryFixtures";
import {
  STORY_LINKS,
  STORY_SHORT_BIO,
  storyProfile,
} from "$lib/components/identity/profileStoryFixtures";
import { presenceFixture } from "$lib/story/turnStateFixtures";

export type DmContextStoryState = "loading" | "error" | "empty" | "populated" | "partial";

export type DmContextStoryWaiting = "viewer" | "partner" | "both" | "nobody";

export type DmContextPromiseChange = "done" | "removed" | "moved" | "probable";

export type DmContextStoryProfile = "none" | "compact" | "banner";

type PromiseRow = DmPromisesResult[number];

type MemoryRow = DmPairMemoriesResult[number];

type ExternalPromiseRow = PairExternalPromisesResult[number];

type PairStateRow = NonNullable<DmPairStateResult>;

type TeamRow = NonNullable<DmWaitingConversationRow["team"]>;

type MemberRow = NonNullable<DmSharedAgentChatRow["member"]>;

type UserRow = NonNullable<MemberRow["user"]>;

type CallRow = Omit<DmNextCallRow, "team" | "post" | "participants">;

type PostRow = NonNullable<DmNextCallRow["post"]>;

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

const member = (person: DmStoryPerson): MemberRow => ({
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

const PARTNER = member(DM_STORY_PARTNER);

const VIEWER = member(DM_STORY_VIEWER);

interface TeamOptions {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly emoji: string;
}

const team = ({ id, name, slug, emoji }: TeamOptions): TeamRow => ({
  id,
  name,
  createdAt: DM_STORY_NOW - 60 * DAY,
  emoji,
  slug,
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
  kind: "chat",
  legacyLatestStreamEntryId: null,
});

const LAUNCH = team({ id: "team-launch", name: "Launch", slug: "launch", emoji: "🚀" });

const OFFSITE = team({ id: "team-offsite", name: "Offsite", slug: "offsite", emoji: "🏕️" });

const DESIGN = team({ id: "team-design", name: "Design", slug: "design", emoji: "🎨" });

const PLATFORM = team({ id: "team-platform", name: "Platform", slug: "platform", emoji: "🧱" });

const GENERAL = team({ id: "team-general", name: "General", slug: "general", emoji: "👋" });

const HIRING = team({ id: "team-hiring", name: "Hiring", slug: "hiring", emoji: "🧲" });

const FINANCE = team({ id: "team-finance", name: "Finance", slug: "finance", emoji: "🧾" });

const RESEARCH = team({ id: "team-research", name: "Research", slug: "research", emoji: "🔬" });

const SALES = team({ id: "team-sales", name: "Sales", slug: "sales", emoji: "📈" });

const SUPPORT = team({ id: "team-support", name: "Support", slug: "support", emoji: "🛟" });

const TRAVEL = team({ id: "team-travel", name: "Travel", slug: "travel", emoji: "🧳" });

const WEBSITE = team({ id: "team-website", name: "Website", slug: "website", emoji: "🌐" });

const circle = (row: TeamRow): DmSharedCircleRow => ({
  ...row,
  connectPeer: undefined,
  teamMembers: [],
});

export const STORY_ALL_CIRCLES: ReadonlyArray<DmSharedCircleRow> = Array.map(
  [
    DESIGN,
    FINANCE,
    GENERAL,
    HIRING,
    LAUNCH,
    OFFSITE,
    PLATFORM,
    RESEARCH,
    SALES,
    SUPPORT,
    TRAVEL,
    WEBSITE,
  ],
  circle,
);

export const STORY_CIRCLES = Array.take(STORY_ALL_CIRCLES, 7);

interface WaitingOptions {
  readonly id: string;
  readonly team: TeamRow;
  readonly title: string;
  readonly on: ReadonlyArray<MemberRow>;
  readonly lastMessageAt: number;
  readonly titleSource?: DmWaitingConversationRow["titleSource"];
}

const waiting = ({
  id,
  team: circleRow,
  title,
  on,
  lastMessageAt,
  titleSource = "machine",
}: WaitingOptions): DmWaitingConversationRow => ({
  id,
  teamId: circleRow.id,
  titleText: title,
  titleSource,
  phase: "waiting",
  circleStatusId: null,
  phaseSource: "machine",
  phaseChangedAt: lastMessageAt,
  whereStands: null,
  lineShown: true,
  waitingWhy: null,
  waitingOnRoom: false,
  agreedStatement: null,
  agreedMessageId: null,
  agreedEvidenceMessageIds: [],
  agreedAt: null,
  agreedProposalScore: null,
  engaged: true,
  openQuestions: [],
  lastMessageAt,
  revision: 1,
  createdAt: lastMessageAt - DAY,
  updatedAt: lastMessageAt,
  team: circleRow,
  members: Array.map(on, (person) => ({
    id: `${id}-${person.id}`,
    teamId: circleRow.id,
    postId: id,
    memberId: person.id,
    participant: true,
    waitingOn: true,
    waitingSince: lastMessageAt,
    messageCount: 3,
    lastMessageAt,
    createdAt: lastMessageAt - DAY,
    updatedAt: lastMessageAt,
    member: person,
  })),
});

export const STORY_WAITING: ReadonlyArray<DmWaitingConversationRow> = [
  waiting({
    id: "post-pricing",
    team: LAUNCH,
    title: "Pricing page copy before the launch email",
    on: [VIEWER],
    lastMessageAt: DM_STORY_NOW - 35 * MINUTE,
  }),
  waiting({
    id: "post-catering",
    team: OFFSITE,
    title: "Catering for the offsite dinner",
    on: [PARTNER],
    lastMessageAt: DM_STORY_NOW - 5 * HOUR,
    titleSource: "person",
  }),
  waiting({
    id: "post-onboarding",
    team: DESIGN,
    title: "Onboarding checklist: which five items make the cut and in what order",
    on: [VIEWER, PARTNER],
    lastMessageAt: DM_STORY_NOW - 2 * DAY,
  }),
];

interface PostOptions {
  readonly id: string;
  readonly team: TeamRow;
  readonly title: string;
  readonly createdAt: number;
  readonly decisionId: string | null;
}

const post = ({ id, team: circleRow, title, createdAt, decisionId }: PostOptions): PostRow => ({
  id,
  title: textContent(title),
  aiGeneratedTitle: null,
  aiGeneratedSummary: null,
  content: EMPTY_DOCUMENT,
  teamId: circleRow.id,
  createdAt,
  updatedAt: createdAt,
  editedAt: null,
  authorId: PARTNER.id,
  appStreamId: null,
  appThreadKey: null,
  promotedAt: null,
  promotedByMemberId: null,
  engagedAt: null,
  lastAppActivityAt: null,
  legacyAppEventCount: 0,
  legacyCommentCount: 14,
  legacyEventCount: 14,
  seeded: false,
  currentDecisionId: decisionId,
  latestDecisionRunId: null,
  liveCallId: null,
  fromChat: true,
  mergedIntoPostId: null,
});

interface DecisionOptions {
  readonly id: string;
  readonly postId: string;
  readonly team: TeamRow;
  readonly title: string;
  readonly decidedAt: number;
}

const decision = ({
  id,
  postId,
  team: circleRow,
  title,
  decidedAt,
}: DecisionOptions): DmJointDecisionRow => ({
  id,
  postId,
  sourceRunId: `run-${id}`,
  titleText: title,
  document: EMPTY_DOCUMENT,
  summaryText: title,
  crossable: false,
  resolvedById: PARTNER.id,
  createdAt: decidedAt,
  updatedAt: decidedAt,
  currentForPost: {
    ...post({ id: postId, team: circleRow, title, createdAt: decidedAt - DAY, decisionId: id }),
    team: circleRow,
  },
  resolvedBy: PARTNER,
});

export const STORY_DECISIONS: ReadonlyArray<DmJointDecisionRow> = [
  decision({
    id: "decision-venue",
    postId: "post-venue",
    team: OFFSITE,
    title: "Book the terrace venue for the October offsite",
    decidedAt: DM_STORY_NOW - 3 * DAY,
  }),
  decision({
    id: "decision-retries",
    postId: "post-retries",
    team: PLATFORM,
    title: "Retry webhooks for 24 hours, then dead-letter them",
    decidedAt: DM_STORY_NOW - 16 * DAY,
  }),
];

interface AgentChatOptions {
  readonly id: string;
  readonly owner: MemberRow;
  readonly title: string | null;
  readonly lastMessageAt: number;
}

const agentChat = ({
  id,
  owner,
  title,
  lastMessageAt,
}: AgentChatOptions): DmSharedAgentChatRow => ({
  id,
  memberId: owner.id,
  organizationId: ORG,
  parentId: null,
  initiatedFromDirectMessageId: null,
  purpose: "chat",
  conversationType: "reintersect",
  title,
  modelProvider: null,
  modelId: null,
  legacyTodoListVersion: null,
  legacyTodoListCompletedAt: null,
  legacyTodos: null,
  reasoningEffort: null,
  contextWindow: null,
  legacyEventCount: 18,
  legacyMessageCount: 9,
  legacyOngoingStreamId: null,
  legacyGenerationRequestedAt: null,
  legacyGenerationRequestedById: null,
  legacyHasError: false,
  hasMultipleParticipants: true,
  legacyQueuePausedAt: null,
  lastRespondedAt: lastMessageAt,
  lastRespondedById: owner.id,
  lastMessageAt,
  createdAt: lastMessageAt - DAY,
  updatedAt: lastMessageAt,
  archivedAt: null,
  deletedAt: null,
  initiatedFromPostId: null,
  initiatedFromReplyId: null,
  copiedFromId: null,
  member: owner,
});

export const STORY_AGENT_CHATS: ReadonlyArray<DmSharedAgentChatRow> = [
  agentChat({
    id: "agent-venues",
    owner: VIEWER,
    title: "Compare the three venue quotes",
    lastMessageAt: DM_STORY_NOW - 50 * MINUTE,
  }),
  agentChat({
    id: "agent-invites",
    owner: PARTNER,
    title: "Draft the offsite invite email",
    lastMessageAt: DM_STORY_NOW - 4 * DAY,
  }),
];

const call = (overrides: Partial<CallRow> & Pick<CallRow, "id" | "status">): CallRow => ({
  organizationId: ORG,
  teamId: null,
  postId: null,
  dmMemberAId: null,
  dmMemberBId: null,
  ringOutcome: null,
  createdById: PARTNER.id,
  origin: "call",
  title: null,
  scheduledFor: null,
  durationMinutes: 30,
  timeZone: null,
  note: null,
  shareToken: "share-token-story",
  recapShareToken: null,
  recapSharedAt: null,
  recapSharedById: null,
  roomName: "room-story",
  roomSid: null,
  startedAt: null,
  endedAt: null,
  endedById: null,
  endReason: null,
  durationSeconds: null,
  lastMemberLeftAt: null,
  presentCount: 0,
  presentMemberCount: 0,
  timelineOriginMs: null,
  transcriptVersion: 0,
  speakerRevision: 0,
  processingStatus: "pending",
  processingFailure: null,
  processingAttempt: 0,
  degraded: false,
  degradedGapMinutes: null,
  liveHeadline: null,
  liveHeadlineAt: null,
  summary: null,
  summaryPromptVersion: null,
  summaryTranscriptVersion: null,
  summaryModel: null,
  summaryAt: null,
  scheduleSequence: 0,
  offRecordSince: null,
  recapDeletedAt: null,
  recapDeletedById: null,
  createdAt: DM_STORY_NOW - DAY,
  updatedAt: DM_STORY_NOW - DAY,
  ...overrides,
});

export const STORY_DIRECT_CALL: DmNextCallRow = {
  ...call({
    id: "call-direct",
    status: "scheduled",
    dmMemberAId: PAIR.memberAId,
    dmMemberBId: PAIR.memberBId,
    scheduledFor: DM_STORY_NOW + 3 * HOUR,
  }),
  team: undefined,
  post: undefined,
  participants: [],
};

export const STORY_LIVE_CIRCLE_CALL: DmNextCallRow = {
  ...call({
    id: "call-offsite",
    status: "live",
    teamId: OFFSITE.id,
    postId: "post-venue",
    title: "Offsite run-through",
    startedAt: DM_STORY_NOW - 6 * MINUTE,
    presentCount: 3,
    presentMemberCount: 3,
  }),
  team: OFFSITE,
  post: post({
    id: "post-venue",
    team: OFFSITE,
    title: "Offsite venue",
    createdAt: DM_STORY_NOW - 4 * DAY,
    decisionId: null,
  }),
  participants: [],
};

interface PromiseOptions {
  readonly id: string;
  readonly owner: MemberRow;
  readonly counterpart: MemberRow;
  readonly text: string;
  readonly dueAt: number | null;
  readonly source?: PromiseRow["source"];
  readonly dmMessageId?: string;
  readonly chatMessageId?: string;
  readonly teamId?: string;
  readonly createdAt: number;
}

const promise = ({
  id,
  owner,
  counterpart,
  text,
  dueAt,
  source = "dm",
  dmMessageId,
  chatMessageId,
  teamId,
  createdAt,
}: PromiseOptions): PromiseRow => ({
  id,
  organizationId: ORG,
  ownerMemberId: owner.id,
  text,
  dueAt,
  source,
  sourceKey: `${source}:${id}`,
  dmMessageId: dmMessageId ?? null,
  chatMessageId: chatMessageId ?? null,
  callId: null,
  teamId: teamId ?? null,
  postId: null,
  pairMemberAId: source === "dm" ? PAIR.memberAId : null,
  pairMemberBId: source === "dm" ? PAIR.memberBId : null,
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
  createdAt,
  updatedAt: createdAt,
  owner,
  counterparts: [
    {
      id: `${id}-counterpart`,
      promiseId: id,
      memberId: counterpart.id,
      createdAt,
      member: counterpart,
    },
  ],
});

export const STORY_PROMISES: ReadonlyArray<PromiseRow> = [
  promise({
    id: "promise-shortlist",
    owner: VIEWER,
    counterpart: PARTNER,
    text: "Send Alex the venue shortlist",
    dueAt: DM_STORY_NOW + 3 * DAY,
    dmMessageId: "dm-final",
    createdAt: DM_STORY_NOW - 40 * MINUTE,
  }),
  promise({
    id: "promise-budget",
    owner: VIEWER,
    counterpart: PARTNER,
    text: "Share the updated offsite budget with the per-head numbers",
    dueAt: DM_STORY_NOW - 2 * DAY,
    source: "circleChat",
    chatMessageId: "comment-budget",
    teamId: OFFSITE.id,
    createdAt: DM_STORY_NOW - 5 * DAY,
  }),
  promise({
    id: "promise-contract",
    owner: PARTNER,
    counterpart: VIEWER,
    text: "Send the signed contract back to the venue",
    dueAt: DM_STORY_NOW - 2 * HOUR,
    dmMessageId: "dm-hold",
    createdAt: DM_STORY_NOW - 4 * MINUTE,
  }),
  promise({
    id: "promise-intro",
    owner: PARTNER,
    counterpart: VIEWER,
    text: "Introduce Sam to the caterer",
    dueAt: null,
    dmMessageId: "dm-terrace",
    createdAt: DM_STORY_NOW - 51 * MINUTE,
  }),
];

interface MemoryOptions {
  readonly id: string;
  readonly text: string;
  readonly createdAt: number;
}

const memory = ({ id, text, createdAt }: MemoryOptions): MemoryRow => ({
  id,
  organizationId: ORG,
  scopeKind: "pair",
  scopeKey: `pair:${PAIR.memberAId}:${PAIR.memberBId}`,
  memberId: null,
  teamId: null,
  repositoryId: null,
  repositoryFullName: null,
  repositoryAvailable: true,
  pairMemberAId: PAIR.memberAId,
  pairMemberBId: PAIR.memberBId,
  kind: "knowledge",
  text,
  salience: "useful",
  contentHash: `hash-${id}`,
  aboutMemberId: null,
  validUntil: null,
  dueAt: null,
  keptAt: null,
  tag: null,
  lastUsedAt: null,
  useCount: 0,
  recentUses: [],
  usageIndexedAt: null,
  supersededAt: null,
  supersededById: null,
  forgottenAt: null,
  forgottenByMemberId: null,
  forgottenReason: null,
  retiredAt: null,
  retractedReason: null,
  extractionVersion: "story",
  createdAt,
  updatedAt: createdAt,
});

export const STORY_MEMORIES: ReadonlyArray<MemoryRow> = [
  memory({
    id: "memory-venue",
    text: "Alex handles venue and catering for the October offsite; Sam signs the contracts.",
    createdAt: DM_STORY_NOW - 2 * DAY,
  }),
  memory({
    id: "memory-mornings",
    text: "They usually sort logistics over direct messages in the morning and keep decisions for the Offsite circle.",
    createdAt: DM_STORY_NOW - 6 * DAY,
  }),
  memory({
    id: "memory-budget",
    text: "The offsite budget is capped at 180 per head.",
    createdAt: DM_STORY_NOW - 9 * DAY,
  }),
];

const QUESTION = dmStoryMessage({
  id: "dm-shortlist",
  from: DM_STORY_PARTNER,
  at: DM_STORY_NOW - 3 * MINUTE,
  text: "Can you send me the venue shortlist before Friday?",
});

const CATERER = dmStoryMessage({
  id: "dm-caterer",
  from: DM_STORY_VIEWER,
  at: DM_STORY_NOW - 2 * MINUTE,
  text: "Which caterer did you go with in the end?",
});

export const STORY_THREAD = [
  ...Array.filter(DM_STORY_THREAD, ({ id }) => id !== "dm-gif"),
  QUESTION,
  CATERER,
];

const WAITING_ON: Record<DmContextStoryWaiting, ReadonlyArray<string>> = {
  viewer: [DM_STORY_VIEWER.id],
  partner: [DM_STORY_PARTNER.id],
  both: [DM_STORY_VIEWER.id, DM_STORY_PARTNER.id],
  nobody: [],
};

const EVIDENCE: Record<DmContextStoryWaiting, ReadonlyArray<string>> = {
  viewer: [QUESTION.id],
  partner: [CATERER.id],
  both: [QUESTION.id, CATERER.id],
  nobody: [],
};

const pairState = (waitingOn: DmContextStoryWaiting): PairStateRow => ({
  id: "pair-state-story",
  organizationId: ORG,
  memberAId: PAIR.memberAId,
  memberBId: PAIR.memberBId,
  waitingOnMemberIds: [...WAITING_ON[waitingOn]],
  waitingEvidenceMessageIds: [...EVIDENCE[waitingOn]],
  waitingSince: waitingOn === "nobody" ? null : DM_STORY_NOW - 3 * MINUTE,
  agreedMessageId: null,
  agreedStatement: null,
  agreedEvidenceMessageIds: [],
  agreedAt: null,
  agreedClearedAt: null,
  settledAskAt: null,
  settledHeardThroughAt: null,
  structuredAt: DM_STORY_NOW - 2 * MINUTE,
  promisesThroughAt: null,
  promisesThroughId: null,
  revision: 1,
  createdAt: DM_STORY_NOW - 30 * DAY,
  updatedAt: DM_STORY_NOW - 2 * MINUTE,
});

const STORY_VENUE_MANAGER = {
  id: "person-marta",
  organizationId: "organization-story",
  kind: "external" as const,
  memberId: null,
  name: "Marta Ruiz",
  normalizedName: "marta ruiz",
  email: "marta@terracehall.com",
  domain: "terracehall.com",
  mergedIntoId: null,
  createdById: null,
  createdAt: DM_STORY_NOW - 10 * DAY,
  updatedAt: DM_STORY_NOW - 10 * DAY,
};

export const STORY_EXTERNAL_PROMISES: ReadonlyArray<ExternalPromiseRow> = [
  {
    id: "person-promise-floor-plan",
    organizationId: "organization-story",
    personId: STORY_VENUE_MANAGER.id,
    teamId: null,
    postId: null,
    owedToMemberId: VIEWER.id,
    text: "Send the terrace floor plan with the heater positions marked",
    quote: null,
    dueAt: DM_STORY_NOW + DAY,
    source: "call",
    sourceKey: "call:story-venue:3",
    callId: "call-story-venue",
    voiceMemoId: null,
    probable: false,
    status: "open",
    resolvedAt: null,
    resolvedById: null,
    resolution: null,
    resolutionRef: null,
    overdueNotifiedAt: null,
    createdAt: DM_STORY_NOW - DAY,
    updatedAt: DM_STORY_NOW - DAY,
    person: STORY_VENUE_MANAGER,
    owedTo: VIEWER,
  },
];

export interface DmContextStoryRows {
  readonly call: DmNextCallRow | undefined;
  readonly promises: ReadonlyArray<PromiseRow>;
  readonly externalPromises: ReadonlyArray<ExternalPromiseRow>;
  readonly closedPromises: ReadonlyArray<PromiseRow>;
  readonly waiting: ReadonlyArray<DmWaitingConversationRow>;
  readonly decisions: ReadonlyArray<DmJointDecisionRow>;
  readonly agentChats: ReadonlyArray<DmSharedAgentChatRow>;
  readonly circles: ReadonlyArray<DmSharedCircleRow>;
  readonly memories: ReadonlyArray<MemoryRow>;
}

const NOTHING: DmContextStoryRows = {
  call: undefined,
  promises: [],
  externalPromises: [],
  closedPromises: [],
  waiting: [],
  decisions: [],
  agentChats: [],
  circles: [],
  memories: [],
};

export const STORY_ROWS: Record<DmContextStoryState, DmContextStoryRows> = {
  loading: NOTHING,
  error: NOTHING,
  empty: NOTHING,
  populated: {
    call: STORY_DIRECT_CALL,
    promises: STORY_PROMISES,
    externalPromises: STORY_EXTERNAL_PROMISES,
    closedPromises: [],
    waiting: STORY_WAITING,
    decisions: STORY_DECISIONS,
    agentChats: STORY_AGENT_CHATS,
    circles: STORY_CIRCLES,
    memories: STORY_MEMORIES,
  },
  partial: {
    ...NOTHING,
    call: STORY_LIVE_CIRCLE_CALL,
    promises: Array.take(STORY_PROMISES, 1),
    circles: Array.take(STORY_CIRCLES, 2),
  },
};

const CONTEXT_ROWS: Record<string, (rows: DmContextStoryRows) => unknown> = {
  "dmContext.nextCall": ({ call: row }) => row,
  "dmExtras.pairPromises": ({ promises }) => promises,
  "people.pairExternalPromises": ({ externalPromises }) => externalPromises,
  "dmExtras.pairPromisesClosedByReintersect": ({ closedPromises }) => closedPromises,
  "dmContext.waitingConversations": ({ waiting: rows }) => rows,
  "dmContext.jointDecisions": ({ decisions }) => decisions,
  "dmContext.sharedAgentChats": ({ agentChats }) => agentChats,
  "dmContext.sharedCircles": ({ circles }) => circles,
  "dmExtras.pairMemories": ({ memories }) => memories,
};

const SIGNED = dmStoryMessage({
  id: "dm-signed",
  from: DM_STORY_PARTNER,
  at: DM_STORY_NOW - MINUTE,
  text: "Signed and sent back to the venue just now.",
});

const PARKING = dmStoryMessage({
  id: "dm-parking",
  from: DM_STORY_VIEWER,
  at: DM_STORY_NOW - 3 * HOUR,
  text: "I'll sort parking passes if the lot fills up.",
});

const LOT = dmStoryMessage({
  id: "dm-lot",
  from: DM_STORY_PARTNER,
  at: DM_STORY_NOW - 2 * HOUR,
  text: "The lot has plenty of space, nobody needs a pass.",
});

interface PromiseChangeStory {
  readonly promises: ReadonlyArray<PromiseRow>;
  readonly closedPromises: ReadonlyArray<PromiseRow>;
  readonly messages: ReadonlyArray<DmStoryMessage>;
  readonly externalPromises?: ReadonlyArray<ExternalPromiseRow>;
}

const PROBABLE_PROMISE_IDS: ReadonlySet<string> = new Set(["promise-shortlist", "promise-intro"]);

const [STILL_OPEN, CONTRACT_PROMISES] = Array.partition(
  STORY_PROMISES,
  ({ id }) => id === "promise-contract",
);

const PROMISE_CHANGES: Record<DmContextPromiseChange, PromiseChangeStory> = {
  done: {
    promises: STILL_OPEN,
    closedPromises: Array.map(CONTRACT_PROMISES, (row) =>
      storyPromiseClosedByReintersect(row, {
        status: "done",
        at: SIGNED.createdAt + 30_000,
        evidence: { source: "dm", messageId: SIGNED.id },
      }),
    ),
    messages: [SIGNED],
  },
  removed: {
    promises: STORY_PROMISES,
    closedPromises: [
      storyPromiseClosedByReintersect(
        promise({
          id: "promise-parking",
          owner: VIEWER,
          counterpart: PARTNER,
          text: "Sort parking passes for the offsite",
          dueAt: DM_STORY_NOW + DAY,
          dmMessageId: PARKING.id,
          createdAt: PARKING.createdAt,
        }),
        {
          status: "dropped",
          at: LOT.createdAt + MINUTE,
          evidence: { source: "dm", messageId: LOT.id },
          kind: "conditional",
        },
      ),
    ],
    messages: [PARKING, LOT],
  },
  moved: {
    promises: Array.map(STORY_PROMISES, (row) =>
      row.id === "promise-shortlist"
        ? { ...row, movedFromDueAt: DM_STORY_NOW + DAY, movedAt: DM_STORY_NOW - 35 * MINUTE }
        : row,
    ),
    closedPromises: [],
    messages: [],
  },
  probable: {
    promises: Array.map(STORY_PROMISES, (row) =>
      PROBABLE_PROMISE_IDS.has(row.id) ? { ...row, probable: true } : row,
    ),
    closedPromises: [],
    messages: [],
    externalPromises: Array.map(STORY_EXTERNAL_PROMISES, (row) => ({ ...row, probable: true })),
  },
};

const STORY_PARTNER_PROFILES: Record<DmContextStoryProfile, unknown> = {
  none: undefined,
  compact: {
    memberId: DM_STORY_PARTNER.id,
    ...storyProfile({ bio: STORY_SHORT_BIO, links: STORY_LINKS.slice(0, 2) }),
  },
  banner: {
    memberId: DM_STORY_PARTNER.id,
    ...storyProfile({
      banner: "teal",
      bio: STORY_SHORT_BIO,
      links: STORY_LINKS.slice(0, 3),
      contact: true,
    }),
    email: "alex@northwind.studio",
  },
};

export interface DmContextViewOptions {
  readonly state: DmContextStoryState;
  readonly waitingOn: DmContextStoryWaiting;
  readonly profile?: DmContextStoryProfile;
  readonly promiseChange?: DmContextPromiseChange | undefined;
  readonly sharedCircles?: number | undefined;
  readonly closedPromiseIds?: ReadonlySet<string>;
  readonly reopenedPromiseIds?: ReadonlySet<string>;
}

const NO_IDS: ReadonlySet<string> = new Set();

export const dmContextViewFor = ({
  state,
  waitingOn,
  profile = "none",
  promiseChange,
  sharedCircles,
  closedPromiseIds = NO_IDS,
  reopenedPromiseIds = NO_IDS,
}: DmContextViewOptions) => {
  const change = promiseChange === undefined ? undefined : PROMISE_CHANGES[promiseChange];
  const chat = dmViewFor({
    state: "populated",
    messages: [...STORY_THREAD, ...(change?.messages ?? [])],
  });
  const rows = STORY_ROWS[state];
  const listed = withReopenedStoryPromises(change ?? rows, reopenedPromiseIds);
  const shown = {
    ...rows,
    promises: Array.filter(listed.promises, ({ id }) => !closedPromiseIds.has(id)),
    closedPromises: listed.closedPromises,
    externalPromises: change?.externalPromises ?? rows.externalPromises,
    circles:
      sharedCircles === undefined ? rows.circles : Array.take(STORY_ALL_CIRCLES, sharedCircles),
  };

  return (queryName: string | undefined, args: unknown): StoryZeroView => {
    if (queryName === "dmExtras.pairState") {
      return { current: pairState(waitingOn), details: COMPLETE };
    }
    if (queryName === "memberProfile.byMember") {
      return { current: STORY_PARTNER_PROFILES[profile], details: COMPLETE };
    }

    const select = queryName === undefined ? undefined : CONTEXT_ROWS[queryName];

    if (select === undefined) return chat(queryName, args);
    if (state === "loading") return { current: select(NOTHING), details: UNKNOWN };
    if (state === "error") return { current: select(NOTHING), details: ERRORED };

    return { current: select(shown), details: COMPLETE };
  };
};

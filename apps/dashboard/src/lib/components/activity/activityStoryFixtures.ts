// i18n-ignore-file: storybook fixtures for the Activity route

import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ConversationSpec } from "$lib/components/circleChat/pane/paneStoryFixtures";
import type { ActivityItemSource } from "./activityEntry";
import { Array, Option, Predicate, Schema } from "effect";
import { commentIdOf, personIn } from "$lib/components/circleChat/pane/paneStoryFixtures";
import {
  DECIDED,
  DISCUSSING,
  LONG_HISTORY,
  STARTED_AS_POST,
  STORY_NOW,
  WAITING_ON_YOU,
} from "$lib/components/circleChat/pane/paneStorySpecs";
import {
  circleRow,
  decodeStoryArgs,
  FAILED,
  LOADING_MANY,
  view,
} from "$lib/components/circleChat/pane/paneStoryViews";
import { memberIdOf, postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
import { CTA_ROWS, CTA_VIEWS } from "./activityCtaStoryFixtures";
import { INTEGRATION_ROWS } from "./activityIntegrationStoryFixtures";
import { POST_ROWS } from "./activityPostStoryFixtures";
import { PUBLISH_ROWS } from "./activityPublishStoryFixtures";
import { SOURCE_VIEWS } from "./activitySourceStoryFixtures";
import {
  MOVE_ROWS,
  SUBJECT_FOLLOW_UP,
  SUBJECT_NEEDS_YOU,
  SUBJECT_VIEWS,
  SUBJECT_WORTH_KNOWING,
} from "./activitySubjectStoryFixtures";

export type ActivityStoryState = "ready" | "loading" | "error" | "empty" | "subjects" | "details";

const MINUTE = 60_000;

const circle = {
  id: circleRow.id,
  name: circleRow.name,
  emoji: circleRow.emoji,
  slug: circleRow.slug,
  kind: circleRow.kind,
};

const actorOf = (id: string) => {
  const [firstName = "", lastName = ""] = personIn(WAITING_ON_YOU.script, id).name.split(" ");

  return { id: memberIdOf(id), user: { firstName, lastName, image: null } };
};

const base = {
  postId: null,
  title: null,
  titleByMachine: false,
  primaryVerb: null,
  target: null,
  unread: true,
  hasOpenRequest: false,
  openRequests: [],
  summary: null,
  unavailableAt: null,
  deletedAt: null,
  snoozedUntil: null,
  reasonActor: null,
  circle: null,
  card: null,
} as const;

const at = (minutesAgo: number) => STORY_NOW - minutesAgo * MINUTE;

const conversationTitle = (spec: ConversationSpec) =>
  spec.script.conversations.find(({ key }) => key === spec.key)?.title ?? spec.key;

export const RATE_LIMITS_ID = "activity-rate-limits";

export const UNAVAILABLE_ID = "activity-unavailable";

const LONG_SUMMARY =
  "Ada asked whether Bramble's nightly sync can stay under the new per-key limit. Juno shared the last week of request counts, and the team is leaning towards a burst allowance rather than raising the base limit, pending your answer on the enterprise tier.";

export const CHAT_REPLY_ID = "activity-chat-reply";

export const DM_DIRECT_ID = "activity-dm-direct";

export const CHAT_REPLY_MESSAGE_ID = commentIdOf(WAITING_ON_YOU.script, "w010");

export const FILED_CHAT_REPLY_ID = "activity-chat-reply-filed";

export const FILED_CHAT_REPLY_MESSAGE_ID = commentIdOf(LONG_HISTORY.script, "w004");

export const FILED_CHAT_REPLY_TITLE = conversationTitle(LONG_HISTORY);

const FILED_CHAT_REPLY_POST_ID = postIdOf(LONG_HISTORY.key);

const FILED_CHAT_REPLY_CARD = {
  id: FILED_CHAT_REPLY_POST_ID,
  teamId: circle.id,
  titleText: FILED_CHAT_REPLY_TITLE,
  titleSource: "machine",
  phase: "done",
  engaged: true,
  circleStatus: undefined,
  team: circle,
};

export const STORY_CIRCLE_NAME = circle.name;

export const STORY_AGENT_CHAT_ID = "agent-chat-read-keys";

const STORY_DM_PARTNER = {
  id: "member-ana",
  user: { firstName: "Ana", lastName: "Ruiz", image: null },
};

export const NEEDS_YOU: ReadonlyArray<ActivityItemSource> = [
  {
    ...base,
    id: "activity-pricing-call",
    subjectKind: "call",
    subjectId: "call-pricing-review",
    hasOpenRequest: true,
    reason: "callSoon",
    title: "Pricing review",
    primaryVerb: "join",
    lastEventAt: at(2),
  },
  {
    ...base,
    id: RATE_LIMITS_ID,
    subjectKind: "conversation",
    subjectId: postIdOf(WAITING_ON_YOU.key),
    postId: postIdOf(WAITING_ON_YOU.key),
    hasOpenRequest: true,
    openRequests: [{ identity: "rate-limits:reply", verb: "reply" }],
    reason: "waitingOnYou",
    titleByMachine: true,
    summary: LONG_SUMMARY,
    primaryVerb: "reply",
    target: commentIdOf(WAITING_ON_YOU.script, WAITING_ON_YOU.until ?? "w001"),
    lastEventAt: at(12),
    reasonActor: actorOf("ada"),
    circle,
    card: {
      titleText: "Public API rate limits for Bramble's sync",
      phase: "waiting",
      engaged: true,
    },
  },
  {
    ...base,
    id: CHAT_REPLY_ID,
    subjectKind: "chatMessage",
    subjectId: CHAT_REPLY_MESSAGE_ID,
    hasOpenRequest: true,
    openRequests: [
      { identity: "chat-reply:reply", verb: "reply" },
      { identity: "chat-reply:answer", verb: "answer" },
    ],
    reason: "repliedToYou",
    primaryVerb: "reply",
    target: CHAT_REPLY_MESSAGE_ID,
    lastEventAt: at(16),
    reasonActor: actorOf("mira"),
    message: { postId: null, team: circle, post: null },
  },
  {
    ...base,
    id: FILED_CHAT_REPLY_ID,
    subjectKind: "chatMessage",
    subjectId: FILED_CHAT_REPLY_MESSAGE_ID,
    hasOpenRequest: true,
    reason: "repliedToYou",
    primaryVerb: "reply",
    target: FILED_CHAT_REPLY_MESSAGE_ID,
    lastEventAt: at(20),
    reasonActor: actorOf("juno"),
    message: { postId: FILED_CHAT_REPLY_POST_ID, team: circle, post: { team: circle } },
  },
  {
    ...base,
    id: "activity-agent-approval",
    subjectKind: "agentChat",
    subjectId: STORY_AGENT_CHAT_ID,
    hasOpenRequest: true,
    reason: "agentApproval",
    title: "Migrate notification read keys",
    titleByMachine: true,
    primaryVerb: "approve",
    agentKind: "claudeCode",
    lastEventAt: at(40),
  },
  {
    ...base,
    id: "activity-agent-failed",
    subjectKind: "agentChat",
    subjectId: "agent-chat-flaky-e2e",
    hasOpenRequest: true,
    reason: "agentFailed",
    unread: false,
    title: "Fix the flaky calls e2e",
    titleByMachine: true,
    primaryVerb: "retry",
    agentKind: "codex",
    lastEventAt: at(52),
    reasonActor: actorOf("mira"),
  },
  {
    ...base,
    id: "activity-agent-question",
    subjectKind: "agentChat",
    subjectId: "agent-chat-churn",
    hasOpenRequest: true,
    reason: "agentQuestion",
    title: "Churn analysis for September",
    titleByMachine: true,
    primaryVerb: "answer",
    agentKind: "reintersect",
    lastEventAt: at(64),
  },
  {
    ...base,
    id: DM_DIRECT_ID,
    subjectKind: "dm",
    subjectId: STORY_DM_PARTNER.id,
    reason: "direct",
    primaryVerb: "reply",
    lastEventAt: at(74),
    reasonActor: STORY_DM_PARTNER,
  },
  {
    ...base,
    id: "activity-dm-answered",
    subjectKind: "dm",
    subjectId: STORY_DM_PARTNER.id,
    hasOpenRequest: true,
    reason: "agentAnswered",
    primaryVerb: "reply",
    lastEventAt: at(78),
  },
  {
    ...base,
    id: "activity-moved-from-dm",
    subjectKind: "conversation",
    subjectId: postIdOf(STARTED_AS_POST.key),
    postId: postIdOf(STARTED_AS_POST.key),
    hasOpenRequest: false,
    reason: "movedFromDm",
    primaryVerb: "reply",
    lastEventAt: at(86),
    reasonActor: actorOf("theo"),
    circle,
    card: { titleText: "Too many Postgres connections at 9am", phase: "doing", engaged: true },
  },
  {
    ...base,
    id: "activity-partner-brief",
    subjectKind: "promise",
    subjectId: "promise-partner-brief",
    hasOpenRequest: true,
    reason: "promiseDue",
    title: "Send the partner brief to Fabia",
    primaryVerb: "markDone",
    lastEventAt: at(95),
  },
  {
    ...base,
    id: "activity-github",
    subjectKind: "integration",
    subjectId: "integration-github",
    hasOpenRequest: true,
    reason: "integrationLost",
    title: "GitHub",
    primaryVerb: "reconnect",
    lastEventAt: at(180),
  },
];

export const WORTH_KNOWING: ReadonlyArray<ActivityItemSource> = [
  {
    ...base,
    id: "activity-sdk-release",
    subjectKind: "conversation",
    subjectId: postIdOf(DISCUSSING.key),
    postId: postIdOf(DISCUSSING.key),
    hasOpenRequest: false,
    reason: "inConversation",
    titleByMachine: true,
    summary: "Mira and Theo agreed to ship 0.9 on Tuesday; Mira is drafting the changelog.",
    lastEventAt: at(25),
    circle,
    card: { titleText: "SDK 0.9 release and changelog", phase: "discussing", engaged: true },
  },
  {
    ...base,
    id: "activity-decided",
    subjectKind: "conversation",
    subjectId: postIdOf(DECIDED.key),
    postId: postIdOf(DECIDED.key),
    hasOpenRequest: false,
    reason: "decided",
    unread: false,
    lastEventAt: at(70),
    reasonActor: actorOf("mira"),
    circle,
    card: { titleText: "Launch the pricing page on Thursday", phase: "decided", engaged: true },
  },
  {
    ...base,
    id: "activity-agent-done-reintersect",
    subjectKind: "agentChat",
    subjectId: "agent-chat-changelog",
    hasOpenRequest: false,
    reason: "agentDone",
    title: "October changelog draft",
    titleByMachine: true,
    primaryVerb: "openChat",
    agentKind: "reintersect",
    unread: false,
    lastEventAt: at(84),
  },
  {
    ...base,
    id: "activity-agent-done-claude",
    subjectKind: "agentChat",
    subjectId: "agent-chat-imports",
    hasOpenRequest: false,
    reason: "agentChanges",
    title: "Chunked Slack imports",
    titleByMachine: true,
    primaryVerb: "review",
    agentKind: "claudeCode",
    lastEventAt: at(96),
  },
  {
    ...base,
    id: "activity-agent-shared-codex",
    subjectKind: "agentChat",
    subjectId: "agent-chat-deploys",
    hasOpenRequest: false,
    reason: "agentShared",
    title: "Why deploys slowed down last week",
    titleByMachine: true,
    primaryVerb: "openChat",
    agentKind: "codex",
    lastEventAt: at(110),
    reasonActor: actorOf("mira"),
  },
  {
    ...base,
    id: UNAVAILABLE_ID,
    subjectKind: "conversation",
    subjectId: "post-hiring-plan",
    postId: "post-hiring-plan",
    hasOpenRequest: false,
    reason: "mentioned",
    unread: false,
    title: "Hiring plan for Q1",
    summary: "Theo asked you to review the interview loop before Friday.",
    unavailableAt: at(100),
    lastEventAt: at(120),
    reasonActor: actorOf("theo"),
  },
  {
    ...base,
    id: "activity-importer-recap",
    subjectKind: "call",
    subjectId: "call-importer-plan",
    hasOpenRequest: false,
    reason: "callSummary",
    title: "Importer launch plan",
    primaryVerb: "readRecap",
    lastEventAt: at(130),
  },
];

const ALL = [
  ...NEEDS_YOU,
  ...WORTH_KNOWING,
  ...SUBJECT_NEEDS_YOU,
  ...SUBJECT_WORTH_KNOWING,
  SUBJECT_FOLLOW_UP,
  ...CTA_ROWS,
  ...PUBLISH_ROWS,
  ...MOVE_ROWS,
  ...INTEGRATION_ROWS,
  ...POST_ROWS,
];

const byLatest = (rows: ReadonlyArray<ActivityItemSource>) =>
  [...rows].sort((a, b) => b.lastEventAt - a.lastEventAt || b.id.localeCompare(a.id));

const LISTS: Readonly<Record<"ready" | "subjects" | "details", ReadonlyArray<ActivityItemSource>>> =
  {
    ready: byLatest([...NEEDS_YOU, ...WORTH_KNOWING]),
    subjects: byLatest([...SUBJECT_NEEDS_YOU, ...SUBJECT_WORTH_KNOWING]),
    details: byLatest([
      ...CTA_ROWS,
      ...PUBLISH_ROWS,
      ...MOVE_ROWS,
      ...INTEGRATION_ROWS,
      ...POST_ROWS,
    ]),
  };

export type ActivityStoryEdit = Partial<
  Pick<
    ActivityItemSource,
    "unread" | "hasOpenRequest" | "deletedAt" | "snoozedUntil" | "lastEventAt" | "summary"
  >
>;

export type ActivityStoryEdits = ReadonlyMap<string, ActivityStoryEdit>;

export interface ActivityStoryBulk {
  readonly id: string;
  readonly kind: "markAllRead" | "deleteAllRead";
  readonly affected: number;
  readonly skipped: number;
  readonly before: ReadonlyMap<string, ActivityStoryEdit | undefined>;
}

export interface ActivityStoryStore {
  readonly edits: Map<string, ActivityStoryEdit>;
  readonly bulks: Map<string, ActivityStoryBulk>;
}

const edited = (row: ActivityItemSource, edits: ActivityStoryEdits) => ({
  ...row,
  ...edits.get(row.id),
});

const isListed = (row: ActivityItemSource) =>
  (row.deletedAt ?? null) === null && (row.snoozedUntil ?? null) === null;

const argOf = (args: unknown, key: string) =>
  Predicate.isRecord(args) && typeof args[key] === "string" ? args[key] : undefined;

const pageOf = (rows: ReadonlyArray<ActivityItemSource>, args: unknown) => {
  const options = Option.getOrUndefined(decodeStoryArgs(args));
  const startId = options?.start?.id ?? null;
  const index = startId === null ? -1 : rows.findIndex((row) => row.id === startId);
  const from = index === -1 ? 0 : index + (options?.inclusive ? 0 : 1);

  return rows.slice(from, from + (options?.limit ?? rows.length));
};

const findRow = (edits: ActivityStoryEdits, matches: (row: ActivityItemSource) => boolean) =>
  view(
    Option.getOrUndefined(Option.map(Array.findFirst(ALL, matches), (row) => edited(row, edits))),
  );

const retainedView = (edits: ActivityStoryEdits, args: unknown) =>
  view(
    Option.match(
      Schema.decodeUnknownOption(Schema.Struct({ ids: Schema.Array(Schema.String) }))(args),
      {
        onNone: () => [],
        onSome: ({ ids }) =>
          ALL.filter((row) => ids.includes(row.id)).map((row) => edited(row, edits)),
      },
    ),
  );

const bulkView = (bulks: ActivityStoryStore["bulks"], args: unknown) => {
  const bulk = bulks.get(argOf(args, "id") ?? "");

  return view(bulk === undefined ? undefined : { ...bulk, before: undefined });
};

const rowViews = ({
  edits,
  bulks,
}: ActivityStoryStore): Readonly<Record<string, (args: unknown) => StoryZeroView | undefined>> => ({
  ...SUBJECT_VIEWS,
  ...CTA_VIEWS,
  ...SOURCE_VIEWS,
  "activity.retained": (args) => retainedView(edits, args),
  "activity.bulkAction": (args) => bulkView(bulks, args),
  "people.person": (args) =>
    view(argOf(args, "memberId") === STORY_DM_PARTNER.id ? STORY_DM_PARTNER : undefined),
  "activity.row": (args) => findRow(edits, (row) => row.id === argOf(args, "id")),
  "circleChat.relatedCard": (args) =>
    view(argOf(args, "postId") === FILED_CHAT_REPLY_POST_ID ? FILED_CHAT_REPLY_CARD : undefined),
  "activity.rowBySubject": (args) =>
    findRow(edits, (row) => `${row.subjectKind}:${row.subjectId}` === argOf(args, "subjectKey")),
});

const ListArgs = Schema.Struct({
  unread: Schema.optional(Schema.Boolean),
});

interface ListViewOptions {
  readonly state: ActivityStoryState;
  readonly rows: ReadonlyArray<ActivityItemSource>;
  readonly args: unknown;
}

const listView = ({ state, rows, args }: ListViewOptions) => {
  if (state === "loading") return LOADING_MANY;
  if (state === "error") return FAILED;

  const { unread = false } = Option.getOrElse(
    Schema.decodeUnknownOption(ListArgs)(args),
    (): typeof ListArgs.Type => ({}),
  );
  const visible = rows.filter((row) => isListed(row) && (!unread || row.unread));

  return view(pageOf(state === "empty" ? [] : visible, args));
};

export const activityViewFor =
  (state: ActivityStoryState, { edits, bulks }: ActivityStoryStore) =>
  (queryName: string | undefined, args: unknown): StoryZeroView | undefined => {
    const name = queryName ?? "";
    const listed = state === "subjects" || state === "details" ? state : "ready";
    const rows = byLatest(LISTS[listed].map((row) => edited(row, edits)));

    if (name === "activity.list") return listView({ state, rows, args });
    if (name === "activity.unreadCount") {
      return view(state === "empty" ? [] : rows.filter((row) => isListed(row) && row.unread));
    }

    return rowViews({ edits, bulks })[name]?.(args);
  };

const EDITS: Readonly<Record<string, ActivityStoryEdit>> = {
  "activity.open": { unread: false },
  "activity.markUnread": { unread: true },
  "activity.remove": { deletedAt: STORY_NOW },
  "activity.snooze": { snoozedUntil: STORY_NOW + 60 * MINUTE },
  "activity.undone": { deletedAt: null },
  "activity.unsnooze": { snoozedUntil: null },
};

export const STAGED_ARRIVAL = {
  id: "activity-importer-recap",
  edit: {
    unread: true,
    lastEventAt: STORY_NOW + MINUTE,
    summary: "Juno added the rollout dates to the recap and asked who owns the Slack import.",
  },
} as const;

const PROMISE_CLOSES: ReadonlySet<string> = new Set(["promise.markDone", "promise.drop"]);

export interface ActivityStoryMutation {
  readonly mutatorName: string;
  readonly args: unknown;
}

const BULK_KINDS: Readonly<Record<string, ActivityStoryBulk["kind"]>> = {
  "activity.markAllRead": "markAllRead",
  "activity.deleteAllRead": "deleteAllRead",
};

const applyBulk = (
  { edits, bulks }: ActivityStoryStore,
  id: string,
  kind: ActivityStoryBulk["kind"],
) => {
  const visible = ALL.map((row) => edited(row, edits)).filter(isListed);
  const chosen = visible.filter((row) => (kind === "markAllRead" ? row.unread : !row.unread));
  const [affected, kept] = Array.partition(chosen, (row) =>
    kind === "deleteAllRead" ? row.hasOpenRequest : false,
  );
  const edit: ActivityStoryEdit =
    kind === "markAllRead" ? { unread: false } : { deletedAt: STORY_NOW };

  bulks.clear();
  bulks.set(id, {
    id,
    kind,
    affected: affected.length,
    skipped: kept.length,
    before: new Map(affected.map((row) => [row.id, edits.get(row.id)])),
  });
  for (const row of affected) edits.set(row.id, { ...edits.get(row.id), ...edit });
};

const undoBulk = ({ edits, bulks }: ActivityStoryStore, id: string) => {
  const bulk = bulks.get(id);

  if (bulk === undefined) return;
  for (const [rowId, before] of bulk.before) {
    if (before === undefined) edits.delete(rowId);
    else edits.set(rowId, before);
  }
  bulks.delete(id);
};

export const applyActivityMutation = (
  store: ActivityStoryStore,
  { mutatorName, args }: ActivityStoryMutation,
) => {
  const { edits } = store;
  const id = argOf(args, "id");
  const edit = EDITS[mutatorName];
  const bulkKind = BULK_KINDS[mutatorName];

  if (id === undefined) return;
  if (bulkKind !== undefined) applyBulk(store, id, bulkKind);
  if (mutatorName === "activity.undoBulk") undoBulk(store, id);
  if (edit !== undefined) edits.set(id, { ...edits.get(id), ...edit });
  if (PROMISE_CLOSES.has(mutatorName)) {
    for (const row of ALL) {
      if (row.subjectId === id) edits.set(row.id, { ...edits.get(row.id), hasOpenRequest: false });
    }
  }
};

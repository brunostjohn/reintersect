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
import {
  SUBJECT_NEEDS_YOU,
  SUBJECT_VIEWS,
  SUBJECT_WORTH_KNOWING,
} from "./activitySubjectStoryFixtures";

export type ActivityStoryState = "ready" | "loading" | "error" | "empty" | "subjects";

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
  state: "new",
  newCount: 1,
  urgency: 0,
  reasonActor: null,
  circle: null,
  card: null,
} as const;

const at = (minutesAgo: number) => STORY_NOW - minutesAgo * MINUTE;

const conversationTitle = (spec: ConversationSpec) =>
  spec.script.conversations.find(({ key }) => key === spec.key)?.title ?? spec.key;

export const RATE_LIMITS_ID = "activity-rate-limits";

export const CHAT_REPLY_ID = "activity-chat-reply";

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
    tier: "needsYou",
    reason: "callSoon",
    title: "Pricing review",
    primaryVerb: "join",
    urgency: 1,
    reasonAt: at(2),
    lastEventAt: at(2),
  },
  {
    ...base,
    id: RATE_LIMITS_ID,
    subjectKind: "conversation",
    subjectId: postIdOf(WAITING_ON_YOU.key),
    postId: postIdOf(WAITING_ON_YOU.key),
    tier: "needsYou",
    reason: "waitingOnYou",
    titleByMachine: true,
    primaryVerb: "reply",
    target: commentIdOf(WAITING_ON_YOU.script, WAITING_ON_YOU.until ?? "w001"),
    newCount: 3,
    reasonAt: at(12),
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
    tier: "needsYou",
    reason: "repliedToYou",
    primaryVerb: "reply",
    target: CHAT_REPLY_MESSAGE_ID,
    reasonAt: at(16),
    lastEventAt: at(16),
    reasonActor: actorOf("mira"),
    message: { postId: null, team: circle, post: null },
  },
  {
    ...base,
    id: FILED_CHAT_REPLY_ID,
    subjectKind: "chatMessage",
    subjectId: FILED_CHAT_REPLY_MESSAGE_ID,
    tier: "needsYou",
    reason: "repliedToYou",
    primaryVerb: "reply",
    target: FILED_CHAT_REPLY_MESSAGE_ID,
    reasonAt: at(20),
    lastEventAt: at(20),
    reasonActor: actorOf("juno"),
    message: { postId: FILED_CHAT_REPLY_POST_ID, team: circle, post: { team: circle } },
  },
  {
    ...base,
    id: "activity-agent-approval",
    subjectKind: "agentChat",
    subjectId: STORY_AGENT_CHAT_ID,
    tier: "needsYou",
    reason: "agentApproval",
    title: "Migrate notification read keys",
    titleByMachine: true,
    primaryVerb: "approve",
    agentKind: "claudeCode",
    reasonAt: at(40),
    lastEventAt: at(40),
  },
  {
    ...base,
    id: "activity-agent-failed",
    subjectKind: "agentChat",
    subjectId: "agent-chat-flaky-e2e",
    tier: "needsYou",
    reason: "agentFailed",
    title: "Fix the flaky calls e2e",
    titleByMachine: true,
    primaryVerb: "retry",
    agentKind: "codex",
    reasonAt: at(52),
    lastEventAt: at(52),
    reasonActor: actorOf("mira"),
  },
  {
    ...base,
    id: "activity-agent-question",
    subjectKind: "agentChat",
    subjectId: "agent-chat-churn",
    tier: "needsYou",
    reason: "agentQuestion",
    title: "Churn analysis for September",
    titleByMachine: true,
    primaryVerb: "answer",
    agentKind: "reintersect",
    reasonAt: at(64),
    lastEventAt: at(64),
  },
  {
    ...base,
    id: "activity-dm-answered",
    subjectKind: "dm",
    subjectId: STORY_DM_PARTNER.id,
    tier: "needsYou",
    reason: "agentAnswered",
    primaryVerb: "reply",
    reasonAt: at(78),
    lastEventAt: at(78),
  },
  {
    ...base,
    id: "activity-moved-from-dm",
    subjectKind: "conversation",
    subjectId: postIdOf(STARTED_AS_POST.key),
    postId: postIdOf(STARTED_AS_POST.key),
    tier: "needsYou",
    reason: "movedFromDm",
    primaryVerb: "reply",
    reasonAt: at(86),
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
    tier: "needsYou",
    reason: "promiseDue",
    title: "Send the partner brief to Fabia",
    primaryVerb: "markDone",
    reasonAt: at(95),
    lastEventAt: at(95),
  },
  {
    ...base,
    id: "activity-github",
    subjectKind: "integration",
    subjectId: "integration-github",
    tier: "needsYou",
    reason: "integrationLost",
    title: "GitHub",
    primaryVerb: "reconnect",
    reasonAt: at(180),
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
    tier: "worthKnowing",
    reason: "inConversation",
    titleByMachine: true,
    newCount: 4,
    reasonAt: at(25),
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
    tier: "worthKnowing",
    reason: "decided",
    state: "seen",
    reasonAt: at(70),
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
    tier: "worthKnowing",
    reason: "agentDone",
    title: "October changelog draft",
    titleByMachine: true,
    primaryVerb: "openChat",
    agentKind: "reintersect",
    state: "seen",
    reasonAt: at(84),
    lastEventAt: at(84),
  },
  {
    ...base,
    id: "activity-agent-done-claude",
    subjectKind: "agentChat",
    subjectId: "agent-chat-imports",
    tier: "worthKnowing",
    reason: "agentChanges",
    title: "Chunked Slack imports",
    titleByMachine: true,
    primaryVerb: "review",
    agentKind: "claudeCode",
    reasonAt: at(96),
    lastEventAt: at(96),
  },
  {
    ...base,
    id: "activity-agent-shared-codex",
    subjectKind: "agentChat",
    subjectId: "agent-chat-deploys",
    tier: "worthKnowing",
    reason: "agentShared",
    title: "Why deploys slowed down last week",
    titleByMachine: true,
    primaryVerb: "openChat",
    agentKind: "codex",
    reasonAt: at(110),
    lastEventAt: at(110),
    reasonActor: actorOf("mira"),
  },
  {
    ...base,
    id: "activity-importer-recap",
    subjectKind: "call",
    subjectId: "call-importer-plan",
    tier: "worthKnowing",
    reason: "callSummary",
    title: "Importer launch plan",
    primaryVerb: "readRecap",
    reasonAt: at(130),
    lastEventAt: at(130),
  },
];

const ALL = [...NEEDS_YOU, ...WORTH_KNOWING, ...SUBJECT_NEEDS_YOU, ...SUBJECT_WORTH_KNOWING];

const LISTS: Readonly<
  Record<
    "needsYou" | "worthKnowing",
    Readonly<Record<"ready" | "subjects", ReadonlyArray<ActivityItemSource>>>
  >
> = {
  needsYou: { ready: NEEDS_YOU, subjects: SUBJECT_NEEDS_YOU },
  worthKnowing: { ready: WORTH_KNOWING, subjects: SUBJECT_WORTH_KNOWING },
};

const argOf = (args: unknown, key: string) =>
  Predicate.isRecord(args) && typeof args[key] === "string" ? args[key] : undefined;

const pageOf = (rows: ReadonlyArray<ActivityItemSource>, args: unknown) => {
  const options = Option.getOrUndefined(decodeStoryArgs(args));
  const startId = options?.start?.id ?? null;
  const index = startId === null ? -1 : rows.findIndex((row) => row.id === startId);
  const from = index === -1 ? 0 : index + (options?.inclusive ? 0 : 1);

  return rows.slice(from, from + (options?.limit ?? rows.length));
};

const findRow = (matches: (row: ActivityItemSource) => boolean) =>
  view(Option.getOrUndefined(Array.findFirst(ALL, matches)));

const ROW_VIEWS: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
  ...SUBJECT_VIEWS,
  "people.person": (args) =>
    view(argOf(args, "memberId") === STORY_DM_PARTNER.id ? STORY_DM_PARTNER : undefined),
  "activity.byId": (args) => findRow((row) => row.id === argOf(args, "id")),
  "circleChat.relatedCard": (args) =>
    view(argOf(args, "postId") === FILED_CHAT_REPLY_POST_ID ? FILED_CHAT_REPLY_CARD : undefined),
  "activity.bySubject": (args) =>
    findRow((row) => `${row.subjectKind}:${row.subjectId}` === argOf(args, "subjectKey")),
};

const LIST_TIERS: Readonly<Record<string, "needsYou" | "worthKnowing">> = {
  "activity.needsYou": "needsYou",
  "activity.worthKnowing": "worthKnowing",
};

interface ListViewOptions {
  readonly state: ActivityStoryState;
  readonly rows: ReadonlyArray<ActivityItemSource>;
  readonly hidden: ReadonlySet<string>;
  readonly args: unknown;
}

const listView = ({ state, rows, hidden, args }: ListViewOptions) => {
  if (state === "loading") return LOADING_MANY;
  if (state === "error") return FAILED;

  const excluded = Schema.decodeUnknownOption(
    Schema.Struct({ excludeIds: Schema.Array(Schema.String) }),
  )(args);
  const visible = rows.filter(
    (row) =>
      !(
        hidden.has(row.id) ||
        Option.exists(excluded, ({ excludeIds }) => excludeIds.includes(row.id))
      ),
  );

  return view(pageOf(state === "empty" ? [] : visible, args));
};

export const activityViewFor =
  (state: ActivityStoryState, hidden: ReadonlySet<string>) =>
  (queryName: string | undefined, args: unknown): StoryZeroView | undefined => {
    const name = queryName ?? "";
    const tier = LIST_TIERS[name];

    const listed = state === "subjects" ? "subjects" : "ready";

    if (name === "activity.retained") {
      const decoded = Schema.decodeUnknownOption(
        Schema.Struct({ ids: Schema.Array(Schema.String) }),
      )(args);
      return view(
        Option.match(decoded, {
          onNone: () => [],
          onSome: ({ ids }) => ALL.filter((row) => ids.includes(row.id)),
        }),
      );
    }
    if (name === "activity.needsYouCount") {
      return view(
        state === "empty" ? [] : LISTS.needsYou[listed].filter((row) => !hidden.has(row.id)),
      );
    }
    if (tier !== undefined) return listView({ state, rows: LISTS[tier][listed], hidden, args });

    return ROW_VIEWS[name]?.(args);
  };

const HIDES: ReadonlySet<string> = new Set(["activity.done", "activity.snooze"]);

const SHOWS: ReadonlySet<string> = new Set(["activity.undone", "activity.unsnooze"]);

const PROMISE_CLOSES: ReadonlySet<string> = new Set(["promise.markDone", "promise.drop"]);

export interface ActivityStoryMutation {
  readonly mutatorName: string;
  readonly args: unknown;
}

export const applyActivityMutation = (
  hidden: Set<string>,
  { mutatorName, args }: ActivityStoryMutation,
) => {
  const id = argOf(args, "id");

  if (id === undefined) return;
  if (HIDES.has(mutatorName)) hidden.add(id);
  if (SHOWS.has(mutatorName)) hidden.delete(id);
  if (PROMISE_CLOSES.has(mutatorName)) {
    for (const row of ALL) if (row.subjectId === id) hidden.add(row.id);
  }
};

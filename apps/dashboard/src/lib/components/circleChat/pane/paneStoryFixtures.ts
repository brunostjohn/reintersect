// i18n-ignore-file: storybook fixtures
import type { ChatScript, ScriptMessage } from "@reintersect/chat-structuring";
import type { ConversationPhase, ConversationStatusCause } from "@reintersect/effect/schema";
import type { CardMemberSource, StatusChangeSource } from "$lib/components/circleChat/rowSources";
import type { FixturePerson } from "$lib/story/chatPlayground/chatRowFixtures";
import { isEventKind, scriptMessages } from "@reintersect/chat-structuring";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Option, pipe } from "effect";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import {
  cardRow,
  citedRow,
  entryIdOf,
  memberIdOf,
  memberRow,
  messageSource,
  postIdOf,
  reactionRow,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { comparePaneEvents } from "./paneTimeline";

const CHANGE_DELAY_MS = 20_000;

const FOLLOW_UP_GAP_MS = 90_000;

const FOLLOW_UPS = [
  { authorId: "kai", text: "retry worker is picking up the backlog" },
  { authorId: "juno", text: "replay endpoint is green on staging" },
  { authorId: "theo", text: "Fieldwork says the first replays landed" },
  { authorId: "ada", text: "dead letter count is down again" },
] as const;

export interface ChangeSpec {
  readonly after: string;
  readonly to: ConversationPhase;
  readonly cause?: ConversationStatusCause;
  readonly room?: boolean;
  readonly waitingOn?: ReadonlyArray<string>;
  readonly by?: string;
  readonly why?: string;
  readonly statusId?: string;
}

export interface StoryDecisionSpec {
  readonly title: string;
  readonly statement: string;
  readonly points: ReadonlyArray<string>;
  readonly after: string;
  readonly by: string;
}

export interface ConversationSpec {
  readonly script: ChatScript;
  readonly key: string;
  readonly titleSource: "machine" | "person";
  readonly whereStands: string | null;
  readonly changes: ReadonlyArray<ChangeSpec>;
  readonly decision?: StoryDecisionSpec;
  readonly agreement?: { readonly after: string; readonly statement: string };
  readonly followUps?: number;
  readonly callTopic?: { readonly after: string; readonly title: string };
  readonly openingFrom?: string;
  readonly until?: string;
  readonly circleStatus?: { readonly id: string; readonly label: string };
  readonly agentWorking?: boolean;
}

export const STORY_STATUSES = [
  { id: "cs-in-review", phase: "doing", label: "In review" },
  { id: "cs-blocked", phase: "waiting", label: "Blocked on a customer" },
] as const;

export const personIn = (script: ChatScript, id: string): FixturePerson =>
  Option.getOrElse(
    Array.findFirst(script.people, (person) => person.id === id),
    (): FixturePerson => ({ id, name: id, kind: "member" }),
  );

const timeOf = (script: ChatScript, atMs: number) => Date.parse(script.startAt) + atMs;

export const commentIdOf = (script: ChatScript, id: string) => `${script.id}.${id}`;

const messageOf = (script: ChatScript, id: string) =>
  Array.findFirst(scriptMessages(script), (message) => message.id === id);

const messageTime = (script: ChatScript, id: string) =>
  Option.match(messageOf(script, id), {
    onNone: () => Date.parse(script.startAt),
    onSome: ({ atMs }) => timeOf(script, atMs),
  });

const citedFor = (script: ChatScript, id: string) =>
  Option.getOrUndefined(
    Option.map(messageOf(script, id), (message) =>
      citedRow({
        id: commentIdOf(script, message.id),
        person: personIn(script, message.authorId),
        text: message.text,
        createdAt: timeOf(script, message.atMs),
      }),
    ),
  );

const followUpMessages = (spec: ConversationSpec, last: ScriptMessage) => {
  const count = spec.followUps ?? 0;
  if (count < 1) return Array.empty<ScriptMessage>();

  return Array.makeBy(count, (index): ScriptMessage => {
    const line = FOLLOW_UPS[index % FOLLOW_UPS.length] ?? FOLLOW_UPS[0];

    return {
      kind: "message",
      id: `${last.id}-follow-${index}`,
      atMs: last.atMs + (index + 1) * FOLLOW_UP_GAP_MS,
      circleId: last.circleId,
      authorId: line.authorId,
      text: line.text,
      pane: false,
      mentions: [],
      references: [],
      attachments: [],
      gold: spec.key,
      hard: false,
    };
  });
};

export const conversationMessages = (spec: ConversationSpec) => {
  const cutoff = pipe(
    Option.fromNullable(spec.until),
    Option.flatMap((id) => messageOf(spec.script, id)),
    Option.map(({ atMs }) => atMs),
    Option.getOrElse(() => Number.POSITIVE_INFINITY),
  );
  const messages = Array.filter(
    scriptMessages(spec.script),
    (message) =>
      message.gold === spec.key && message.id !== spec.openingFrom && message.atMs <= cutoff,
  );

  return Option.match(Array.last(messages), {
    onNone: () => messages,
    onSome: (last) => [...messages, ...followUpMessages(spec, last)],
  });
};

const changeTime = (script: ChatScript, after: string) =>
  messageTime(script, after) + CHANGE_DELAY_MS;

export const storyDecisionDocument = ({ statement, points }: StoryDecisionSpec) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: statement }] },
    {
      type: "bulletList",
      content: Array.map(points, (point) => ({
        type: "listItem",
        content: [{ type: "paragraph", content: [{ type: "text", text: point }] }],
      })),
    },
  ],
});

const storyDecision = (spec: ConversationSpec, decision: StoryDecisionSpec) => ({
  id: `decision-${spec.key}`,
  postId: postIdOf(spec.key),
  titleText: decision.title,
  summaryText: decision.statement,
  document: storyDecisionDocument(decision),
  createdAt: changeTime(spec.script, decision.after),
  updatedAt: changeTime(spec.script, decision.after),
});

const statusChanges = (spec: ConversationSpec) =>
  Array.reverse(
    Array.map(
      spec.changes,
      (change, index): StatusChangeSource => ({
        id: `change-${spec.key}-${index}`,
        fromPhase: index === 0 ? null : (spec.changes[index - 1]?.to ?? null),
        toPhase: change.to,
        toStatusId: change.statusId ?? null,
        source: change.by === undefined ? "machine" : "person",
        cause: change.cause ?? (change.by === undefined ? "rules" : "person"),
        waitingOnMemberIds: Array.map(change.waitingOn ?? [], memberIdOf),
        waitingOnRoom: change.room === true,
        createdAt: changeTime(spec.script, change.after),
        toStatus: undefined,
        actorMember:
          change.by === undefined ? undefined : memberRow(personIn(spec.script, change.by)),
        whyMessage: change.why === undefined ? undefined : citedFor(spec.script, change.why),
      }),
    ),
  );

const membersFor = (spec: ConversationSpec, waiting: ReadonlyArray<string>) => {
  const authors = Array.dedupe(Array.map(conversationMessages(spec), ({ authorId }) => authorId));
  const everyone = Array.dedupe([...authors, ...waiting]);

  return Array.map(
    everyone,
    (id): CardMemberSource => ({
      memberId: memberIdOf(id),
      participant: authors.includes(id),
      waitingOn: waiting.includes(id),
      member: memberRow(personIn(spec.script, id)),
    }),
  );
};

export const storyCard = (spec: ConversationSpec) => {
  const messages = conversationMessages(spec);
  const opening = pipe(
    Option.fromNullable(spec.openingFrom),
    Option.flatMap((id) => messageOf(spec.script, id)),
  );
  const first = Option.orElse(opening, () => Array.head(messages));
  const last = Array.last(messages);
  const latest = spec.changes.at(-1);
  const createdAt = Option.match(first, {
    onNone: () => Date.parse(spec.script.startAt),
    onSome: ({ atMs }) => timeOf(spec.script, atMs),
  });
  const lastMessageAt = Option.match(last, {
    onNone: () => createdAt,
    onSome: ({ atMs }) => timeOf(spec.script, atMs),
  });
  const starter = Option.match(first, {
    onNone: () => personIn(spec.script, "ada"),
    onSome: ({ authorId }) => personIn(spec.script, authorId),
  });
  const base = cardRow({
    conversation: spec.key,
    title:
      spec.script.conversations.find((conversation) => conversation.key === spec.key)?.title ??
      spec.key,
    titleSource: spec.titleSource,
    phase: latest?.to ?? "discussing",
    phaseSource: latest?.by === undefined ? "machine" : "person",
    phaseChangedAt: latest === undefined ? createdAt : changeTime(spec.script, latest.after),
    createdAt,
    lastMessageAt,
    whereStands: spec.whereStands,
    starter,
    members: membersFor(spec, latest?.waitingOn ?? []),
    statusChanges: statusChanges(spec),
    commentCount: messages.length,
    agreed:
      spec.agreement === undefined
        ? null
        : {
            statement: spec.agreement.statement,
            messageId: commentIdOf(spec.script, spec.agreement.after),
            at: changeTime(spec.script, spec.agreement.after),
          },
    decided: spec.decision !== undefined,
  });

  return {
    ...base,
    waitingOnRoom: latest?.room === true,
    circleStatusId: spec.circleStatus?.id ?? null,
    circleStatus:
      spec.circleStatus === undefined
        ? undefined
        : { ...spec.circleStatus, state: "active" as const },
    agentWorking: spec.agentWorking ?? false,
    post: {
      ...base.post,
      content: Option.match(opening, {
        onNone: () => ({ type: "doc", content: [] }),
        onSome: ({ text }) => plainTextDoc(text),
      }),
      fromChat: Option.isNone(opening),
      createdAt,
      updatedAt: lastMessageAt,
      mergedIntoPostId: null,
      currentDecision: spec.decision === undefined ? undefined : storyDecision(spec, spec.decision),
    },
  };
};

export type StoryCard = ReturnType<typeof storyCard>;

const replyEvent = (spec: ConversationSpec, message: ScriptMessage) => {
  const { script } = spec;
  const createdAt = timeOf(script, message.atMs);
  const id = deterministicUlid(createdAt, `${spec.key}.${message.id}`);
  const replyTo = pipe(
    Option.fromNullable(message.replyToId),
    Option.flatMap((replied) => messageOf(script, replied)),
    Option.flatMap((replied) =>
      Option.map(Option.fromNullable(citedFor(script, replied.id)), (cited) => ({
        ...cited,
        streamEntry: { id: entryIdOf(replied.atMs, replied.id) },
      })),
    ),
    Option.getOrUndefined,
  );
  const reactions = Array.map(
    Array.filter(
      Array.filter(script.events, isEventKind("reaction")),
      (reaction) => reaction.messageId === message.id,
    ),
    (reaction, index) =>
      reactionRow({
        id: `reaction-${message.id}-${index}`,
        emoji: reaction.emoji,
        person: personIn(script, reaction.actorId),
      }),
  );

  return {
    id,
    kind: "reply",
    rootPostId: postIdOf(spec.key),
    parentId: null,
    sortPath: id,
    replyId: commentIdOf(script, message.id),
    actorMemberId: memberIdOf(message.authorId),
    reply: {
      ...messageSource({
        id: commentIdOf(script, message.id),
        person: personIn(script, message.authorId),
        text: message.text,
        createdAt,
        postId: postIdOf(spec.key),
        filing: "machine",
        replyTo,
        reactions,
      }),
      updatedAt: createdAt,
      streamEntry: { id: entryIdOf(message.atMs, message.id) },
      subscribers: [],
    },
  };
};

const activityEvent = (spec: ConversationSpec, kind: string, after: string) => {
  const at = changeTime(spec.script, after);
  const id = deterministicUlid(at, `${spec.key}.${kind}`);

  return { id, kind, rootPostId: postIdOf(spec.key), parentId: null, sortPath: id, replyId: null };
};

export const storyEvents = (spec: ConversationSpec) => {
  const decision = Option.map(Option.fromNullable(spec.decision), ({ after, by }) => ({
    ...activityEvent(spec, "postResolved", after),
    decisionId: `decision-${spec.key}`,
    actorMemberId: memberIdOf(by),
    actorMember: memberRow(personIn(spec.script, by)),
  }));
  const callTopic = Option.map(Option.fromNullable(spec.callTopic), ({ after, title }) => ({
    ...activityEvent(spec, "callTopic", after),
    callTopicIndex: 0,
    call: { id: `call-${spec.key}`, postId: postIdOf(spec.key), title },
  }));

  return Array.sort(
    [
      ...Array.map(conversationMessages(spec), (message) => replyEvent(spec, message)),
      ...Option.toArray(decision),
      ...Option.toArray(callTopic),
    ],
    comparePaneEvents,
  );
};

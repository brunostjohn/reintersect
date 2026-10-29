import type { StorySourceKind } from "@reintersect/effect/schema";
import type { AssignJudgeStory, SourceLabel, SourceRef } from "./types.ts";
import { CallSummarySchema } from "@reintersect/calls";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Schema, String } from "effect";
import { VOICE_MEMO_TEXT_SELECT } from "#ai/voiceMemoTexts";
import { memoMessageText, memoUnitTexts } from "#stories/units/memos";
import { whenAny } from "./rows.ts";

const UNTITLED = "Untitled";

const RECENT_SOURCE_TITLES = 5;

const RECENT_SOURCE_SELECT = {
  sourceKey: true,
  kind: true,
  postId: true,
  callId: true,
  decisionId: true,
  agentConversationId: true,
  codingSessionId: true,
  dmFirstMessageId: true,
} satisfies Prisma.StorySourceSelect;

type RecentSourceRow = Prisma.StorySourceGetPayload<{ select: typeof RECENT_SOURCE_SELECT }>;

export interface LoadSourceLabelsOptions {
  readonly organizationId: string;
  readonly refs: ReadonlyArray<SourceRef>;
}

export interface LoadJudgeStoriesOptions {
  readonly organizationId: string;
  readonly storyIds: ReadonlyArray<string>;
  readonly gateKeys: ReadonlyArray<string>;
}

const present = (text: string | null | undefined) =>
  Option.filter(Option.fromNullable(text), String.isNonEmpty);

const titled = (title: Option.Option<string>) => Option.getOrElse(title, () => UNTITLED);

const labelKey = (kind: StorySourceKind, id: string) => `${kind}:${id}`;

interface KeyedOptions<A> {
  readonly kind: StorySourceKind;
  readonly rows: ReadonlyArray<A>;
  readonly labelOf: (row: A) => SourceLabel;
}

const keyed = <A extends { readonly id: string }>({ kind, rows, labelOf }: KeyedOptions<A>) =>
  Array.map(rows, (row) => [labelKey(kind, row.id), labelOf(row)] as const);

export const loadSourceLabels = Effect.fn("stories.assign.labels")(function* ({
  organizationId,
  refs,
}: LoadSourceLabelsOptions) {
  const db = yield* PrismaService;

  const idsOf = (kind: StorySourceKind) =>
    Array.dedupe(
      Array.filterMap(refs, (ref) => Option.liftPredicate(ref.id, () => ref.kind === kind)),
    );
  const postIds = idsOf("conversation");
  const decisionIds = idsOf("decision");
  const callIds = idsOf("call");
  const chatIds = idsOf("agentChat");
  const messageIds = idsOf("dmWindow");
  const sessionIds = idsOf("codingSession");

  const cards = yield* whenAny(
    postIds,
    db.conversationCard.findMany({
      where: { id: { in: postIds }, team: { orgId: organizationId } },
      select: {
        id: true,
        titleText: true,
        whereStands: true,
        agreedStatement: true,
        team: { select: { name: true } },
      },
    }),
  );
  const decisions = yield* whenAny(
    decisionIds,
    db.teamMessageBoardPostDecision.findMany({
      where: { id: { in: decisionIds }, post: { team: { orgId: organizationId } } },
      select: { id: true, titleText: true },
    }),
  );
  const calls = yield* whenAny(
    callIds,
    db.call.findMany({
      where: { id: { in: callIds }, organizationId },
      select: { id: true, title: true, summary: true, team: { select: { name: true } } },
    }),
  );
  const chats = yield* whenAny(
    chatIds,
    db.memberAgentConversation.findMany({
      where: { id: { in: chatIds }, organizationId },
      select: {
        id: true,
        title: true,
        summaries: {
          where: { deletedAt: null },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 1,
          select: { summary: true },
        },
      },
    }),
  );
  const messages = yield* whenAny(
    messageIds,
    db.memberChatMessage.findMany({
      where: { id: { in: messageIds }, fromMember: { organizationId } },
      select: { id: true, content: true, voiceMemos: { select: VOICE_MEMO_TEXT_SELECT } },
    }),
  );
  const sessions = yield* whenAny(
    sessionIds,
    db.agentCodingSession.findMany({
      where: { id: { in: sessionIds }, organizationId },
      select: { id: true, repositoryFullName: true, branch: true },
    }),
  );

  const labels = HashMap.fromIterable([
    ...keyed({
      kind: "conversation",
      rows: cards,
      labelOf: (card) => ({
        title: titled(present(card.titleText)),
        line: Option.orElse(present(card.whereStands), () => present(card.agreedStatement)),
        place: Option.some(card.team.name),
      }),
    }),
    ...keyed({
      kind: "decision",
      rows: decisions,
      labelOf: (decision) => ({
        title: titled(present(decision.titleText)),
        line: Option.none(),
        place: Option.none(),
      }),
    }),
    ...keyed({
      kind: "call",
      rows: calls,
      labelOf: (call) => {
        const headline = Option.map(
          Schema.decodeUnknownOption(CallSummarySchema)(call.summary),
          (summary) => summary.headline,
        );

        return {
          title: titled(Option.orElse(present(call.title), () => headline)),
          line: headline,
          place: Option.map(Option.fromNullable(call.team), ({ name }) => name),
        };
      },
    }),
    ...keyed({
      kind: "agentChat",
      rows: chats,
      labelOf: (chat) => ({
        title: titled(present(chat.title)),
        line: Option.flatMap(Array.head(chat.summaries), ({ summary }) => present(summary)),
        place: Option.none(),
      }),
    }),
    ...keyed({
      kind: "dmWindow",
      rows: messages,
      labelOf: (message) => ({
        title: UNTITLED,
        line: present(
          memoMessageText({ content: message.content, memos: memoUnitTexts(message.voiceMemos) }),
        ),
        place: Option.none(),
      }),
    }),
    ...keyed({
      kind: "codingSession",
      rows: sessions,
      labelOf: (session) => ({
        title: titled(present(session.repositoryFullName)),
        line: present(session.branch),
        place: Option.none(),
      }),
    }),
  ]);

  return HashMap.fromIterable(
    Array.filterMap(refs, ({ sourceKey, kind, id }) =>
      Option.map(HashMap.get(labels, labelKey(kind, id)), (label) => [sourceKey, label] as const),
    ),
  );
});

const sourceRefOf = (source: RecentSourceRow) =>
  Option.map(
    Option.firstSomeOf([
      Option.fromNullable(source.postId),
      Option.fromNullable(source.decisionId),
      Option.fromNullable(source.callId),
      Option.fromNullable(source.agentConversationId),
      Option.fromNullable(source.codingSessionId),
      Option.fromNullable(source.dmFirstMessageId),
    ]),
    (id): SourceRef => ({ sourceKey: source.sourceKey, kind: source.kind, id }),
  );

export const loadJudgeStories = Effect.fn("stories.assign.judgeStories")(function* ({
  organizationId,
  storyIds,
  gateKeys,
}: LoadJudgeStoriesOptions) {
  const db = yield* PrismaService;

  const stories = yield* whenAny(
    storyIds,
    db.story.findMany({
      where: { id: { in: Array.dedupe(storyIds) }, organizationId },
      select: {
        id: true,
        title: true,
        emoji: true,
        whereStands: true,
        sources: {
          where: { state: "active", gateKey: { in: Array.dedupe(gateKeys) } },
          orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }],
          take: RECENT_SOURCE_TITLES,
          select: RECENT_SOURCE_SELECT,
        },
      },
    }),
  );
  const labels = yield* loadSourceLabels({
    organizationId,
    refs: Array.filterMap(
      Array.flatMap(stories, ({ sources }) => sources),
      sourceRefOf,
    ),
  });

  return Array.map(
    stories,
    (story): AssignJudgeStory => ({
      id: story.id,
      title: story.title,
      emoji: present(story.emoji),
      now: present(story.whereStands),
      recentSourceTitles: Array.filterMap(story.sources, ({ sourceKey }) =>
        Option.map(HashMap.get(labels, sourceKey), ({ title }) => title),
      ),
    }),
  );
});

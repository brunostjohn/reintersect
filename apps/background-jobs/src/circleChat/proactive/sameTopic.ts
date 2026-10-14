import type { ConversationCard, SameTopicInput } from "@reintersect/chat-structuring/contract";
import type { ProactiveContext } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { MeilisearchService } from "@reintersect/effect/services";
import { EMBEDDER_NAME_BY_INDEX, type PostsIndexDocument } from "@reintersect/effect/types";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { CARD_LAST_MESSAGES } from "#circleChat/constants";
import { CARD_SELECT, toConversationCard } from "#circleChat/load/cards";
import { toStructuringMessage } from "#circleChat/load/messages";
import { loadPeople, referencedPeople } from "#circleChat/load/people";
import { loadCardMessageRows } from "#circleChat/load/rows";
import { connectedCirclePeerId } from "#services/connectedCircles";
import { ruleCheck, runModelCheck, silent, speak } from "./check.ts";
import {
  SAME_TOPIC_LIVE_WINDOW,
  SAME_TOPIC_MIN_CONFIDENCE,
  SAME_TOPIC_SEARCH_LIMIT,
} from "./config.ts";
import { sameTopicKey } from "./limits.ts";
import {
  SameTopicAnswerSchema,
  STRUCTURING_SAME_TOPIC_PROMPT_VERSION,
  sameTopicPromptParts,
} from "./prompts.ts";

const LIVE_PHASES = ["discussing", "waiting", "agreed", "doing"] as const;

const HYBRID_SEMANTIC_RATIO = 0.85;

const withLastMessages = Effect.fn("circleChat.proactive.sameTopic.card")(function* (
  card: ConversationCard,
) {
  const rows = Array.map(
    yield* loadCardMessageRows(card.id, CARD_LAST_MESSAGES),
    toStructuringMessage,
  );

  return {
    rows,
    card: { ...card, lastMessages: Array.map(rows, ({ message }) => message) },
  };
});

interface SearchElsewhereOptions {
  readonly context: ProactiveContext;
  readonly query: string;
}

const searchElsewhere = Effect.fn("circleChat.proactive.sameTopic.search")(function* ({
  context,
  query,
}: SearchElsewhereOptions) {
  const meilisearch = yield* MeilisearchService;

  const filter = `orgId = ${JSON.stringify(context.circle.organizationId)} AND teamId != ${JSON.stringify(context.circle.teamId)}`;

  return yield* meilisearch
    .multiSearch<PostsIndexDocument>({
      queries: [
        {
          indexUid: "posts",
          q: query,
          filter,
          limit: SAME_TOPIC_SEARCH_LIMIT,
          attributesToSearchOn: ["titleWithoutMarkdown", "betterTitle", "summaryWithoutMarkdown"],
          attributesToRetrieve: ["id"],
          hybrid: { embedder: EMBEDDER_NAME_BY_INDEX.posts, semanticRatio: HYBRID_SEMANTIC_RATIO },
        },
      ],
    })
    .pipe(
      Effect.map(({ results }) =>
        Array.flatMap(Array.fromIterable(results), ({ hits }) => Array.map(hits, ({ id }) => id)),
      ),
      Effect.catchTag("MeilisearchError", () => Effect.succeed(Array.empty<string>())),
    );
});

const liveElsewhere = Effect.fn("circleChat.proactive.sameTopic.candidates")(function* (
  context: ProactiveContext,
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.conversationCard.findMany({
    where: {
      id: { in: Array.dedupe(ids) },
      teamId: { not: context.circle.teamId },
      phase: { in: [...LIVE_PHASES] },
      lastMessageAt: {
        gte: new Date(context.nowMs - Duration.toMillis(SAME_TOPIC_LIVE_WINDOW)),
      },
      team: { orgId: context.circle.organizationId, kind: "chat" },
      post: { mergedIntoPostId: null },
    },
    select: {
      ...CARD_SELECT,
      team: { select: { id: true, name: true, connectPeer: { select: CHAT_CAPABLE_PEER_SELECT } } },
    },
  });
  const chatRows = Array.filter(rows, ({ team }) => isChatCapableCircle(team));

  return Array.head(
    Array.filterMap(ids, (id) => Array.findFirst(chatRows, (row) => row.id === id)),
  );
});

export const everyMemberSees = Effect.fn("circleChat.proactive.everyMemberSees")(function* (
  teamId: string,
  otherTeamId: string,
) {
  const db = yield* PrismaService;

  const connected = yield* connectedCirclePeerId(teamId);

  if (Option.isSome(connected)) return false;

  const outsider = yield* db.teamMember.findFirst({
    where: {
      teamId,
      disabled: false,
      member: {
        deactivated: false,
        teamMember: { none: { teamId: otherTeamId, disabled: false } },
      },
    },
    select: { id: true },
  });

  return outsider === null;
});

export const checkSameTopic = Effect.fn("circleChat.proactive.sameTopic")(function* (
  context: ProactiveContext,
) {
  const a = yield* withLastMessages(context.conversation);
  const hits = yield* searchElsewhere({ context, query: `${a.card.title} ${a.card.line}`.trim() });
  const other = yield* liveElsewhere(context, hits);

  if (Option.isNone(other))
    return ruleCheck({ postId: context.card.postId }, silent("no_candidate"));

  const b = yield* withLastMessages(toConversationCard(other.value).card);
  const input: SameTopicInput = { a: a.card, b: b.card };
  const logged = { a: a.card, b: { id: other.value.id } };
  const named = yield* everyMemberSees(context.circle.teamId, other.value.team.id);
  const rows = [...a.rows, ...b.rows];
  const people = yield* loadPeople({
    rows,
    ids: referencedPeople({ messages: [], cards: [a.card, b.card] }),
  });

  return yield* runModelCheck({
    context,
    task: "same_topic",
    input: logged,
    schema: SameTopicAnswerSchema,
    prompt: sameTopicPromptParts({ input, people, at: new Date(context.nowMs).toISOString() }),
    promptVersion: STRUCTURING_SAME_TOPIC_PROMPT_VERSION,
    privacy: Array.some(rows, ({ message }) => message.source !== "native"),
    problems: ({ confidence }) =>
      Number.isFinite(confidence) && confidence >= 0 && confidence <= 1
        ? []
        : ["confidence must be between 0 and 1"],
    verdict: ({ relation, confidence }) =>
      relation === "same" && confidence >= SAME_TOPIC_MIN_CONFIDENCE
        ? speak({
            text: pipe(
              Option.liftPredicate(other.value.team.name, () => named),
              Option.match({
                onNone: () => m.circle_chat_machine_proactive_same_topic_elsewhere(),
                onSome: (circle) => m.circle_chat_machine_proactive_same_topic_named({ circle }),
              }),
            ),
            decisionId: Option.none(),
            relatedPostId: Option.liftPredicate(other.value.id, () => named),
            citations: [],
            keys: [sameTopicKey(context.card.postId, other.value.id)],
          })
        : silent("rejected"),
  });
});

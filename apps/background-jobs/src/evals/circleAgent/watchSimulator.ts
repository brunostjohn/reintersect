import type { CircleAgentEvalOrigin } from "#evals/circleAgent/sceneSchemas";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { Array, Match, Option, pipe, Schema } from "effect";
import { EVAL_POST_ID } from "#evals/circleAgent/origin";
import { EVAL_NOW } from "#evals/circleAgent/room";
import { EVAL_CIRCLE_ID } from "#evals/circleAgent/simulatorState";

const ConversationArgs = Schema.Struct({ conversationId: Schema.String });

type WatchHit = Extract<CircleAgentEvalOrigin, { readonly kind: "watch" }>["hits"][number];

const conversationIdOf = (permalink: string) =>
  Option.getOrElse(Array.last(new URL(permalink).pathname.split("/")), () => permalink);

const watchHits = (input: CircleAgentEvalInput) =>
  Option.flatMap(Option.fromNullable(input.origin), (origin) =>
    Match.value(origin).pipe(
      Match.when({ kind: "watch" }, ({ hits }) => hits),
      Match.option,
    ),
  );

const hitConversation = (input: CircleAgentEvalInput, { title, permalink, opening }: WatchHit) => ({
  id: conversationIdOf(permalink),
  kind: "post",
  title,
  content: opening ?? title,
  authorName: null,
  authorMemberId: null,
  circle: null,
  createdAt: new Date(input.now ?? EVAL_NOW).toISOString(),
  messageCount: 0,
  url: permalink,
  fromChat: false,
  card: null,
  attachments: [],
  decision: null,
  previous: null,
  next: null,
  messages: [],
});

const CURRENT_CONVERSATION_URL = getConversationPermalink({
  origin: "https://app.reintersect.com",
  postId: EVAL_POST_ID,
  teamSlug: EVAL_CIRCLE_ID,
});

const BRIEF_TITLE = /^Conversation: (.+)$/m;

const currentConversation = (input: CircleAgentEvalInput) =>
  Option.map(Option.fromNullable(input.brief), (brief) =>
    hitConversation(input, {
      title: Option.getOrElse(
        Option.flatMap(Option.fromNullable(BRIEF_TITLE.exec(brief)), (match) =>
          Option.fromNullable(match[1]),
        ),
        () => "This conversation",
      ),
      permalink: CURRENT_CONVERSATION_URL,
      opening: brief,
    }),
  );

const isCurrentConversation = (conversationId: string) =>
  conversationId === EVAL_POST_ID || conversationId === CURRENT_CONVERSATION_URL;

export const simulateConversationRead = (input: CircleAgentEvalInput, args: unknown) =>
  pipe(
    Schema.decodeUnknownOption(ConversationArgs)(args),
    Option.filter(({ conversationId }) => isCurrentConversation(conversationId)),
    Option.flatMap(() => currentConversation(input)),
    Option.orElse(() => simulateWatchHitRead(input, args)),
  );

export const simulateWatchHitRead = (input: CircleAgentEvalInput, args: unknown) =>
  pipe(
    Option.all({
      hits: watchHits(input),
      requested: Schema.decodeUnknownOption(ConversationArgs)(args),
    }),
    Option.flatMap(({ hits, requested: { conversationId } }) =>
      Array.findFirst(
        hits,
        ({ permalink }) =>
          permalink === conversationId || conversationIdOf(permalink) === conversationId,
      ),
    ),
    Option.map((hit) => hitConversation(input, hit)),
  );

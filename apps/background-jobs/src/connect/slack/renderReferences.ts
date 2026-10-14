import type { SlackReferenceResource } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ReferenceNodeAttrs } from "#connect/chat/renderReferences";
import { PrismaService } from "@reintersect/database";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { ExternalReferenceAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Option, Record, Schema } from "effect";
import { referenceNodes } from "#connect/chat/renderReferences";

const CONVERSATION_PREFIX = "post:";

const MS_PER_SECOND = 1000;

export const externalReferenceAttrsOf = (documents: ReadonlyArray<JSONContent>) =>
  Array.filterMap(referenceNodes(documents), ({ attrs }) =>
    Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(attrs),
  );

export const loadConversationReferenceResources = Effect.fn("connect.slack.conversationResources")(
  function* (references: ReadonlyArray<ReferenceNodeAttrs>) {
    const db = yield* PrismaService;

    const conversations = Array.filterMap(references, (attrs) =>
      Option.map(
        Option.liftPredicate(
          attrs,
          ({ provider, identifier }) =>
            provider === "reintersect" && identifier.startsWith(CONVERSATION_PREFIX),
        ),
        ({ identifier }) => ({ attrs, postId: identifier.slice(CONVERSATION_PREFIX.length) }),
      ),
    );

    if (!Array.isNonEmptyReadonlyArray(conversations)) {
      return Record.empty<string, SlackReferenceResource>();
    }

    const posts = yield* db.teamMessageBoardPost.findMany({
      where: { id: { in: Array.dedupe(Array.map(conversations, ({ postId }) => postId)) } },
      select: { id: true, currentDecision: { select: { createdAt: true, crossable: true } } },
    });
    const settled = HashMap.fromIterable(
      Array.filterMap(posts, ({ id, currentDecision }) =>
        Option.map(
          Option.filter(Option.fromNullable(currentDecision), ({ crossable }) => crossable),
          ({ createdAt }) => [id, Math.floor(createdAt.getTime() / MS_PER_SECOND)] as const,
        ),
      ),
    );

    return Record.fromEntries(
      Array.map(
        conversations,
        ({ attrs, postId }) =>
          [
            connectViewReferenceKey(attrs),
            {
              title: null,
              description: null,
              siteName: null,
              imageUrl: null,
              settledAt: Option.getOrNull(HashMap.get(settled, postId)),
            } satisfies SlackReferenceResource,
          ] as const,
      ),
    );
  },
);

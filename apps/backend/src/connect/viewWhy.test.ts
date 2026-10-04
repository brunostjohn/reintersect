import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { connectViewReferenceKey, parseWebReferenceUrl, webRef } from "@reintersect/effect/schema";
import { Effect, Layer, Option } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { loadViewConversation } from "./view";
import { loadViewReplies } from "./viewReplies";
import { minutesAfterBase, seedConnection, seedPost, seedReply } from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const webIdentifier = (url: string) =>
  Option.getOrThrow(Option.fromNullable(parseWebReferenceUrl(url))).identifier;

const webAttrs = (url: string) => ({
  provider: "web",
  identifier: webIdentifier(url),
  url,
  title: "Launch notes",
});

const referenceKey = (url: string) => connectViewReferenceKey(webAttrs(url));

const pageRef = (url: string) => webRef(webIdentifier(url));

const blocks = (...urls: ReadonlyArray<string>) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Worth a read." }] },
    ...urls.map((url) => ({ type: "referenceBlock", attrs: webAttrs(url) })),
  ],
});

const seedPage = (url: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectorResource.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Web",
        externalRef: pageRef(url),
        url,
        title: "Launch notes",
        description: "",
        details: {},
        syncedAt: new Date(),
      },
    }),
  );

interface SeedLineOptions {
  readonly commentId: string | null;
  readonly postId: string;
  readonly crossable: boolean;
  readonly url: string;
}

const seedLine = ({ commentId, crossable, postId, url }: SeedLineOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.referenceContext.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId,
        commentId,
        hostKey: commentId ?? "post",
        provider: "Web",
        externalRef: pageRef(url),
        status: "ready",
        line: `Why ${url} matters`,
        quote: "A span of the page.",
        crossable,
      },
    }),
  );

describe("connect viewer why lines", () => {
  it.effect("shows a shared message's connected-mode line and nothing else", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const shared = "https://example.com/launch";
      const older = "https://example.com/older";
      const internalOnly = "https://example.com/internal";

      yield* Effect.forEach([shared, older, internalOnly], seedPage, { discard: true });

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
        content: blocks(shared),
      });
      const reply = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Two more",
        content: blocks(older, internalOnly),
      });
      const internal = yield* seedReply({
        postId: post.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Between us",
        internal: true,
        content: blocks(internalOnly),
      });

      yield* seedLine({ commentId: null, postId: post.id, crossable: true, url: shared });
      yield* seedLine({ commentId: reply.id, postId: post.id, crossable: false, url: older });
      yield* seedLine({
        commentId: internal.id,
        postId: post.id,
        crossable: true,
        url: internalOnly,
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const replies = yield* loadViewReplies({
        connectionId,
        key,
        postId: post.id,
        request: ViewWindowRequest.Head(),
        limit: 10,
      });

      expect(conversation.resources.referenceWhy).toStrictEqual({
        [post.id]: {
          [referenceKey(shared)]: { line: `Why ${shared} matters`, quote: "A span of the page." },
        },
      });
      expect(replies.resources.referenceWhy).toStrictEqual({});
      expect(JSON.stringify(replies)).not.toContain(`Why ${internalOnly} matters`);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps each message's own line when the post and a reply share a link", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key } = yield* seedConnection;

      const shared = "https://example.com/launch";

      yield* seedPage(shared);

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
        content: blocks(shared),
      });
      const reply = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Same page",
        content: blocks(shared),
      });

      yield* seedLine({ commentId: null, postId: post.id, crossable: true, url: shared });
      yield* seedLine({ commentId: reply.id, postId: post.id, crossable: true, url: shared });
      yield* db.referenceContext.updateMany({
        where: { commentId: reply.id },
        data: { line: "The reply's own reason" },
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const replies = yield* loadViewReplies({
        connectionId,
        key,
        postId: post.id,
        request: ViewWindowRequest.Head(),
        limit: 10,
      });

      expect(conversation.resources.referenceWhy[post.id]?.[referenceKey(shared)]?.line).toBe(
        `Why ${shared} matters`,
      );
      expect(replies.resources.referenceWhy).toStrictEqual({
        [reply.id]: {
          [referenceKey(shared)]: { line: "The reply's own reason", quote: "A span of the page." },
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});

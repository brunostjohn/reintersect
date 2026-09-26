import type { ConnectorResourceLink } from "@reintersect/effect/schema";
import type { ExtractedReferenceForm, MessageReferences } from "#memory/referenceExtraction";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { connectorResourceRefDetails } from "@reintersect/effect/schema";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { pruneReferenceContexts, replacePostOccurrences } from "#memory/referenceOccurrences";

const POST_ID = "reference-occurrences-post";

const REPLY_ID = "reference-occurrences-reply";

const PULL_REQUEST: ConnectorResourceLink = {
  provider: "Github",
  externalRef: "github:pr:reintersect/reintersect#12",
  url: "https://github.com/reintersect/reintersect/pull/12",
};

const ARTICLE: ConnectorResourceLink = {
  provider: "Web",
  externalRef: "web:https://example.com/articles/digest-window",
  url: "https://example.com/articles/digest-window",
};

const GUIDE: ConnectorResourceLink = {
  provider: "Web",
  externalRef: "web:https://example.com/guide",
  url: "https://example.com/guide",
};

const testLayer = createAllDbsLayer({ seed: true });

const document = { type: "doc", content: [] };

const seedThread = Effect.fn("test.seedThread")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: document,
      content: document,
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: { id: REPLY_ID, postId: POST_ID, authorId: FABIA_MEMBER_ID, content: document },
  });
  yield* db.connectorResource.createMany({
    data: Array.map([PULL_REQUEST, ARTICLE, GUIDE], (link) => ({
      organizationId: REINTERSECT_ORG_ID,
      provider: link.provider,
      externalRef: link.externalRef,
      url: link.url,
      title: link.externalRef,
      description: "",
      details: connectorResourceRefDetails(link),
    })),
  });
});

const message = (
  source: Pick<MessageReferences, "authorMemberId" | "sourceId" | "sourceKind">,
  ...references: ReadonlyArray<readonly [ConnectorResourceLink, ExtractedReferenceForm]>
): MessageReferences => ({
  ...source,
  references: Array.map(references, ([link, form], position) => ({
    form,
    link,
    nodeTitle: null,
    position,
  })),
});

const postSource = {
  authorMemberId: BRUNO_MEMBER_ID,
  sourceId: POST_ID,
  sourceKind: "post",
} as const;

const replySource = {
  authorMemberId: FABIA_MEMBER_ID,
  sourceId: REPLY_ID,
  sourceKind: "reply",
} as const;

const replace = (...messages: ReadonlyArray<MessageReferences>) =>
  replacePostOccurrences({ messages, organizationId: REINTERSECT_ORG_ID, postId: POST_ID });

const stored = Effect.fn("test.stored")(function* () {
  const db = yield* PrismaService;

  return yield* db.referenceOccurrence.findMany({
    where: { postId: POST_ID },
    select: { externalRef: true, form: true, position: true, replyId: true, sourceKind: true },
    orderBy: [{ sourceKind: "asc" }, { position: "asc" }],
  });
});

describe("replacePostOccurrences", () => {
  it.effect(
    "writes the occurrence set and reports the blocks and every web record that changed",
    () =>
      Effect.gen(function* () {
        yield* seedThread();

        const first = yield* replace(
          message(postSource, [PULL_REQUEST, "block"], [ARTICLE, "link"]),
          message(replySource, [GUIDE, "block"]),
        );

        expect(first).toEqual({
          blocks: [
            { commentId: null, externalRef: PULL_REQUEST.externalRef, provider: "Github" },
            { commentId: REPLY_ID, externalRef: GUIDE.externalRef, provider: "Web" },
          ],
          changedWebRefs: [ARTICLE.externalRef, GUIDE.externalRef],
        });

        const second = yield* replace(
          message(postSource, [ARTICLE, "chip"], [PULL_REQUEST, "link"]),
          message(replySource),
        );

        expect(second).toEqual({ blocks: [], changedWebRefs: [GUIDE.externalRef] });
        expect(yield* stored()).toEqual([
          {
            externalRef: ARTICLE.externalRef,
            form: "chip",
            position: 0,
            replyId: null,
            sourceKind: "post",
          },
          {
            externalRef: PULL_REQUEST.externalRef,
            form: "link",
            position: 1,
            replyId: null,
            sourceKind: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("pruneReferenceContexts", () => {
  it.effect(
    "deletes the context rows whose host no longer carries the block",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();
        yield* db.referenceContext.createMany({
          data: [
            { hostKey: "post", link: PULL_REQUEST, commentId: null },
            { hostKey: REPLY_ID, link: PULL_REQUEST, commentId: REPLY_ID },
            { hostKey: REPLY_ID, link: GUIDE, commentId: REPLY_ID },
          ].map(({ commentId, hostKey, link }) => ({
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            commentId,
            hostKey,
            provider: link.provider,
            externalRef: link.externalRef,
          })),
        });

        yield* pruneReferenceContexts({
          blocks: [
            { commentId: null, externalRef: PULL_REQUEST.externalRef, provider: "Github" },
            { commentId: REPLY_ID, externalRef: GUIDE.externalRef, provider: "Web" },
          ],
          postId: POST_ID,
        });

        expect(
          yield* db.referenceContext.findMany({
            where: { postId: POST_ID },
            select: { externalRef: true, hostKey: true },
            orderBy: { externalRef: "asc" },
          }),
        ).toEqual([
          { externalRef: PULL_REQUEST.externalRef, hostKey: "post" },
          { externalRef: GUIDE.externalRef, hostKey: REPLY_ID },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

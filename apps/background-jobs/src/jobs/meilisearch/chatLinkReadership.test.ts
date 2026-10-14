import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { webRef } from "@reintersect/effect/schema";
import { WebPages } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { ConfigProvider, Effect, HashSet, Layer, Option } from "effect";
import {
  linkDocumentId,
  loadLinkDocument,
  loadLiveLinkDocumentIds,
} from "#jobs/meilisearch/linkDocuments";
import { seedWebPage } from "#testFixtures/webPages";

const TEST_TIMEOUT = { timeout: 60_000 };

const CHAT_LINK = "https://example.com/shared-in-the-chat";

const REFERENCE = { externalRef: webRef(CHAT_LINK), organizationId: REINTERSECT_ORG_ID };

const MESSAGE_ID = "chat-link-readership-message";

const SYNCED_AT = new Date("2026-10-12T09:00:00.000Z");

const inDevelopment = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const searchLayer = () => {
  const dbLayer = createAllDbsLayer({ seed: true });

  return Layer.merge(dbLayer, WebPages.Default.pipe(Layer.provide(dbLayer)));
};

const seedUnfiledChatLink = Effect.fn("test.seedUnfiledChatLink")(function* () {
  const db = yield* PrismaService;

  yield* seedWebPage({
    url: CHAT_LINK,
    title: "Pricing notes",
    text: "Pricing notes\nAnnual plans drop the toggle.",
  });
  yield* db.connectorResource.update({
    where: { organizationId_externalRef: REFERENCE },
    data: { syncedAt: SYNCED_AT },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: MESSAGE_ID,
      teamId: FRENS_TEAM_ID,
      postId: null,
      filing: "pending",
      authorId: BRUNO_MEMBER_ID,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: CHAT_LINK }] }],
      },
    },
  });
  yield* db.referenceOccurrence.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: REFERENCE.externalRef,
      sourceKind: "reply",
      sourceId: MESSAGE_ID,
      replyId: MESSAGE_ID,
      teamId: FRENS_TEAM_ID,
      authorMemberId: BRUNO_MEMBER_ID,
      form: "link",
      position: 0,
    },
  });
});

describe("a link shared in an unfiled chat message", () => {
  it.effect(
    "is readable to the circle and its sharer only, before it is filed",
    () =>
      Effect.gen(function* () {
        yield* seedUnfiledChatLink();

        const document = yield* loadLinkDocument(REFERENCE);
        const liveIds = yield* loadLiveLinkDocumentIds();

        expect(Option.getOrThrow(document)).toMatchObject({
          id: linkDocumentId(REFERENCE),
          circleIds: [FRENS_TEAM_ID],
          memberIds: [BRUNO_MEMBER_ID],
          sharedByMemberIds: [BRUNO_MEMBER_ID],
        });
        expect(HashSet.has(liveIds, linkDocumentId(REFERENCE))).toBe(true);
      }).pipe(inDevelopment, Effect.provide(searchLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "leaves search once the message is deleted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedUnfiledChatLink();
        yield* db.teamMessageBoardPostComment.delete({ where: { id: MESSAGE_ID } });

        expect(Option.isNone(yield* loadLinkDocument(REFERENCE))).toBe(true);
      }).pipe(inDevelopment, Effect.provide(searchLayer())),
    TEST_TIMEOUT,
  );
});

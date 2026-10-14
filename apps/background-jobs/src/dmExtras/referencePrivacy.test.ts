import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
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

const DIRECT_LINK = "https://example.com/only-in-a-direct-message";

const REFERENCE = { externalRef: webRef(DIRECT_LINK), organizationId: REINTERSECT_ORG_ID };

const SYNCED_AT = new Date("2026-10-12T09:00:00.000Z");

const inDevelopment = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const searchLayer = () => {
  const dbLayer = createAllDbsLayer({ seed: true });

  return Layer.merge(dbLayer, WebPages.Default.pipe(Layer.provide(dbLayer)));
};

const seedDirectLink = Effect.fn("test.seedDirectLink")(function* () {
  const db = yield* PrismaService;

  yield* seedWebPage({
    url: DIRECT_LINK,
    title: "Plan",
    text: "Plan\nThe rollout starts on the sixth.",
  });
  yield* db.connectorResource.update({
    where: { organizationId_externalRef: REFERENCE },
    data: { syncedAt: SYNCED_AT },
  });

  const message = yield* db.memberChatMessage.create({
    data: {
      fromMemberId: BRUNO_MEMBER_ID,
      toMemberId: FABIA_MEMBER_ID,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: DIRECT_LINK }] }],
      },
    },
  });

  yield* db.referenceOccurrence.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: REFERENCE.externalRef,
      sourceKind: "direct_message",
      sourceId: message.id,
      directMessageId: message.id,
      authorMemberId: BRUNO_MEMBER_ID,
      form: "link",
      position: 0,
    },
  });
});

describe("a link shared only in a direct message", () => {
  it.effect(
    "has no document in workspace link search",
    () =>
      Effect.gen(function* () {
        yield* seedDirectLink();

        const document = yield* loadLinkDocument(REFERENCE);
        const liveIds = yield* loadLiveLinkDocumentIds();

        expect(Option.isNone(document)).toBe(true);
        expect(HashSet.has(liveIds, linkDocumentId(REFERENCE))).toBe(false);
      }).pipe(inDevelopment, Effect.provide(searchLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "adds neither person to the search document once someone else shares the link in a circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedDirectLink();
        yield* db.referenceOccurrence.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Web",
            externalRef: REFERENCE.externalRef,
            sourceKind: "post",
            sourceId: ALL_HANDS_DISCUSSION_POST_ID,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            authorMemberId: AUSTIN_MEMBER_ID,
            form: "link",
            position: 0,
          },
        });

        const document = yield* loadLinkDocument(REFERENCE);

        expect(Option.getOrThrow(document)).toMatchObject({
          id: linkDocumentId(REFERENCE),
          circleIds: [ALL_HANDS_TEAM_ID],
          memberIds: [AUSTIN_MEMBER_ID],
          sharedByMemberIds: [AUSTIN_MEMBER_ID],
        });
      }).pipe(inDevelopment, Effect.provide(searchLayer())),
    TEST_TIMEOUT,
  );
});

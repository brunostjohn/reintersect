import type { ConnectorResourceLink } from "@reintersect/effect/schema";
import type { ExtractedReferenceForm, MessageReferences } from "#memory/referenceExtraction";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { connectorResourceRefDetails } from "@reintersect/effect/schema";
import { recordAppCircleInvitations } from "@reintersect/effect/services";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, HashMap, HashSet, Order } from "effect";
import {
  loadHistoricalOnlyRefs,
  pruneReferenceContexts,
  replacePostOccurrences,
} from "#memory/referenceOccurrences";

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

const DEPLOY_EXTERNAL_ID = "dpl_1";

const DEPLOY_URL = "https://deploys.example.com/acme/web/dpl_1";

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

const seedDeployApp = Effect.gen(function* () {
  const db = yield* PrismaService;

  const app = yield* db.app.create({
    data: {
      slug: "deploys",
      name: "Deploys",
      organizationId: REINTERSECT_ORG_ID,
      clientId: "deploys-client",
    },
    select: { id: true },
  });
  const version = yield* db.appVersion.create({
    data: {
      appId: app.id,
      number: 1,
      manifest: { events: ["reference.created", "reference.removed"] },
      manifestHash: "manifest-hash",
      accessDigest: "access-digest",
      status: "Published",
      createdVia: "Member",
    },
    select: { id: true },
  });
  const install = yield* db.appInstall.create({
    data: {
      appId: app.id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "Workspace",
      versionId: version.id,
      scopes: ["conversations:read"],
    },
    select: { id: true },
  });
  const deployment: ConnectorResourceLink = {
    provider: "Integration",
    externalRef: `integration:${app.id}:deployment:${DEPLOY_EXTERNAL_ID}`,
    url: DEPLOY_URL,
  };

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: deployment.provider,
      externalRef: deployment.externalRef,
      url: deployment.url,
      title: "Deploy dpl_1",
      description: "Ready in production",
      details: { _tag: "integration", version: 3, access: "granted", revision: 7 },
    },
  });

  return { deployment, installId: install.id };
});

const inviteToAllHands = (installId: string) =>
  recordAppCircleInvitations([{ installId, circleId: ALL_HANDS_TEAM_ID }]);

const referenceEvent = (replyId: string | null) => ({
  reference: {
    kind: "deployment",
    externalId: DEPLOY_EXTERNAL_ID,
    url: DEPLOY_URL,
    version: 7,
    circleId: ALL_HANDS_TEAM_ID,
    conversationId: POST_ID,
    replyId,
  },
});

const replace = (...messages: ReadonlyArray<MessageReferences>) =>
  replacePostOccurrences({
    messages,
    organizationId: REINTERSECT_ORG_ID,
    postId: POST_ID,
    teamId: ALL_HANDS_TEAM_ID,
  });

const CHAT_MESSAGE_ID = "reference-occurrences-chat-message";

const chatSource = {
  authorMemberId: FABIA_MEMBER_ID,
  sourceId: CHAT_MESSAGE_ID,
  sourceKind: "reply",
} as const;

const seedUnfiledChatShare = Effect.fn("test.seedUnfiledChatShare")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: CHAT_MESSAGE_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: null,
      filing: "pending",
      authorId: FABIA_MEMBER_ID,
      content: document,
    },
  });
  yield* db.referenceOccurrence.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: ARTICLE.provider,
      externalRef: ARTICLE.externalRef,
      sourceKind: "reply",
      sourceId: CHAT_MESSAGE_ID,
      replyId: CHAT_MESSAGE_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorMemberId: FABIA_MEMBER_ID,
      form: "link",
      position: 0,
    },
  });
});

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

  it.effect(
    "scopes every occurrence to the conversation's circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();
        yield* replace(
          message(postSource, [PULL_REQUEST, "chip"]),
          message(replySource, [GUIDE, "link"]),
        );

        const rows = yield* db.referenceOccurrence.findMany({
          where: { postId: POST_ID },
          select: { teamId: true },
        });

        expect(Array.map(rows, ({ teamId }) => teamId)).toEqual([
          ALL_HANDS_TEAM_ID,
          ALL_HANDS_TEAM_ID,
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "attaches a chat message's share to the conversation it is filed into without a second row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();
        yield* seedUnfiledChatShare();
        yield* db.teamMessageBoardPostComment.update({
          where: { id: CHAT_MESSAGE_ID },
          data: { postId: POST_ID, filing: "machine" },
        });
        yield* replace(message(chatSource, [ARTICLE, "link"]));

        expect(
          yield* db.referenceOccurrence.findMany({
            where: { sourceId: CHAT_MESSAGE_ID },
            select: { postId: true, replyId: true, teamId: true, externalRef: true },
          }),
        ).toEqual([
          {
            postId: POST_ID,
            replyId: CHAT_MESSAGE_ID,
            teamId: ALL_HANDS_TEAM_ID,
            externalRef: ARTICLE.externalRef,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("replacePostOccurrences app reference events", () => {
  it.effect(
    "enqueues reference.created and reference.removed with the occurrence writes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();

        const { deployment, installId } = yield* seedDeployApp;
        const deliveries = db.appDelivery.findMany({
          where: { installId },
          select: { class: true, type: true, payload: true },
        });

        yield* inviteToAllHands(installId);
        yield* replace(
          message(postSource, [deployment, "chip"], [ARTICLE, "link"]),
          message(replySource, [deployment, "link"]),
        );

        const afterAdd = yield* deliveries;

        yield* replace(
          message(postSource, [deployment, "block"], [ARTICLE, "link"]),
          message(replySource),
        );

        const afterRemove = yield* deliveries;

        expect(afterAdd).toHaveLength(2);
        expect(afterAdd).toEqual(
          expect.arrayContaining([
            { class: "Lifecycle", type: "reference.created", payload: referenceEvent(null) },
            { class: "Lifecycle", type: "reference.created", payload: referenceEvent(REPLY_ID) },
          ]),
        );
        expect(afterRemove).toHaveLength(3);
        expect(afterRemove).toContainEqual({
          class: "Lifecycle",
          type: "reference.removed",
          payload: referenceEvent(REPLY_ID),
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "tells no app about references in a private circle it was never invited to",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();

        const { deployment, installId } = yield* seedDeployApp;

        yield* replace(message(postSource, [deployment, "chip"]));

        expect(yield* db.appDelivery.count({ where: { installId } })).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const HISTORY_AT = new Date("2026-08-04T09:30:00.000Z");

const importReply = Effect.fn("test.importReply")(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: "reference-occurrences-import",
      organizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "export",
      historyMode: "chat",
    },
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: "reference-occurrences-archive",
      organizationId: REINTERSECT_ORG_ID,
      importId: "reference-occurrences-import",
      provider: "slack",
      teamId: ALL_HANDS_TEAM_ID,
      sourceChannelId: "C_ENG",
      sourceChannelName: "eng",
      sourceMessageId: "1754299800.000100",
      kind: "message",
      plainText: "Imported",
      createdAt: HISTORY_AT,
      commentId: REPLY_ID,
      materializedAt: HISTORY_AT,
    },
  });
});

describe("replacePostOccurrences with imported history", () => {
  it.effect(
    "dates imported occurrences at their message's time and tells no app about them",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();

        const { deployment, installId } = yield* seedDeployApp;
        const historicalAt = HashMap.fromIterable<string, Date>([[REPLY_ID, HISTORY_AT]]);
        const deliveries = db.appDelivery.findMany({
          where: { installId },
          select: { type: true, payload: true },
        });
        const replaceWithHistory = (...messages: ReadonlyArray<MessageReferences>) =>
          replacePostOccurrences({
            messages,
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            teamId: ALL_HANDS_TEAM_ID,
            historicalAt,
          });

        yield* inviteToAllHands(installId);
        yield* importReply();
        yield* replaceWithHistory(
          message(postSource, [ARTICLE, "link"]),
          message(replySource, [deployment, "chip"], [PULL_REQUEST, "link"]),
        );

        const dated = yield* db.referenceOccurrence.findMany({
          where: { postId: POST_ID },
          select: { sourceKind: true, createdAt: true },
        });

        expect(yield* deliveries).toEqual([]);
        expect(
          Array.map(
            Array.filter(dated, ({ sourceKind }) => sourceKind === "reply"),
            ({ createdAt }) => createdAt.toISOString(),
          ),
        ).toEqual([HISTORY_AT.toISOString(), HISTORY_AT.toISOString()]);
        expect(
          Array.every(
            Array.filter(dated, ({ sourceKind }) => sourceKind === "post"),
            ({ createdAt }) => createdAt.getTime() !== HISTORY_AT.getTime(),
          ),
        ).toBe(true);
        expect(
          Array.sort(
            HashSet.toValues(yield* loadHistoricalOnlyRefs({ postId: POST_ID, historicalAt })),
            Order.string,
          ),
        ).toEqual(Array.sort([deployment.externalRef, PULL_REQUEST.externalRef], Order.string));

        yield* replaceWithHistory(message(postSource, [deployment, "chip"]), message(replySource));

        expect(yield* deliveries).toEqual([
          { type: "reference.created", payload: referenceEvent(null) },
        ]);
        expect(
          HashSet.toValues(yield* loadHistoricalOnlyRefs({ postId: POST_ID, historicalAt })),
        ).toEqual([]);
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
          hostKeys: ["post", REPLY_ID],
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

  it.effect(
    "keeps the line of a message filed into the conversation after the run loaded it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();
        yield* seedUnfiledChatShare();
        yield* db.teamMessageBoardPostComment.update({
          where: { id: CHAT_MESSAGE_ID },
          data: { postId: POST_ID, filing: "machine" },
        });
        yield* db.referenceContext.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: POST_ID,
            commentId: CHAT_MESSAGE_ID,
            hostKey: CHAT_MESSAGE_ID,
            provider: ARTICLE.provider,
            externalRef: ARTICLE.externalRef,
          },
        });

        yield* pruneReferenceContexts({
          blocks: [],
          postId: POST_ID,
          hostKeys: ["post", REPLY_ID],
        });

        expect(
          yield* db.referenceContext.findMany({
            where: { postId: POST_ID },
            select: { hostKey: true },
          }),
        ).toEqual([{ hostKey: CHAT_MESSAGE_ID }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("replacePostOccurrences delete guard", () => {
  it.effect(
    "leaves a share whose message is no longer filed in the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();
        yield* seedUnfiledChatShare();
        yield* db.referenceOccurrence.updateMany({
          where: { sourceId: CHAT_MESSAGE_ID },
          data: { postId: POST_ID },
        });

        yield* replace(message(postSource), message(replySource));

        expect(
          yield* db.referenceOccurrence.findMany({
            where: { sourceId: CHAT_MESSAGE_ID },
            select: { postId: true, externalRef: true },
          }),
        ).toEqual([{ postId: POST_ID, externalRef: ARTICLE.externalRef }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "still removes a share its filed message no longer holds",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread();
        yield* seedUnfiledChatShare();
        yield* db.teamMessageBoardPostComment.update({
          where: { id: CHAT_MESSAGE_ID },
          data: { postId: POST_ID, filing: "machine" },
        });
        yield* db.referenceOccurrence.updateMany({
          where: { sourceId: CHAT_MESSAGE_ID },
          data: { postId: POST_ID },
        });

        yield* replace(message(chatSource));

        expect(yield* db.referenceOccurrence.count({ where: { sourceId: CHAT_MESSAGE_ID } })).toBe(
          0,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

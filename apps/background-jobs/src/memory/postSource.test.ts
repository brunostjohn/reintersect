import type { MemoryExtractionSource } from "@reintersect/agent-memory";
import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, SUBJECT_ROLE_MEMORY_KINDS } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
  ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
  ALL_HANDS_OWNER_TEAM_MEMBER_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { adjustPostCounts } from "@reintersect/database/turnState";
import { normalizeLinkUrl } from "@reintersect/effect/links";
import {
  CIRCLE_AGENT_ACTOR_ID,
  parseConnectorResourceUrl,
  webRef,
} from "@reintersect/effect/schema";
import { WebPages } from "@reintersect/effect/services";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { loadPostMemoryWindow } from "#memory/postMemoryWindow";
import { buildPostMemorySource, POST_SELECT } from "#memory/postSource";
import { MEMORY_ATTACHMENT_BLOCK_HEADER } from "#memory/sourceAttachments";
import { MEMORY_LINK_BLOCK_HEADER } from "#memory/sourceLinks";
import { memoryWindowHash } from "#memory/watermark";
import { makeCirclePublic } from "#stories/regate/testFixtures";
import {
  SLACK_MEMORY_IMPORT_ID,
  SLACK_MEMORY_POST_ID,
  seedSlackMemoryArchive,
  seedSlackMemoryChannels,
} from "#testFixtures/chatArchiveMemory";

const FIRST_RUN_POST_ID = "memory-post-source-first";
const SECOND_RUN_POST_ID = "memory-post-source-second";
const SECRET_POST_ID = "memory-post-source-secret";
const EDITED_REPLY_POST_ID = "memory-post-source-edited-reply";
const EDITED_BODY_POST_ID = "memory-post-source-edited-body";
const APPENDED_POST_ID = "memory-post-source-appended";
const STAYING_POST_ID = "memory-post-source-staying";
const MOVED_IN_POST_ID = "memory-post-source-moved-in";
const RENAMED_POST_ID = "memory-post-source-renamed";
const RETOUCHED_POST_ID = "memory-post-source-retouched";
const PERSON_MOVED_POST_ID = "memory-post-source-person-moved";
const MIRROR_FILED_POST_ID = "memory-post-source-mirror-filed";
const THREAD_REPLY_POST_ID = "memory-post-source-thread-reply";
const AGENT_THREAD_POST_ID = "memory-post-source-agent-thread";
const UNFILED_OUT_POST_ID = "memory-post-source-unfiled-out";
const BUMPED_POST_ID = "memory-post-source-bumped-post";
const BUMPED_REPLY_POST_ID = "memory-post-source-bumped-reply";
const SETTLED_POST_ID = "memory-post-source-settled";
const ATTACHMENT_POST_ID = "memory-post-source-attachment";
const LINKED_POST_ID = "memory-post-source-linked";
const FOREIGN_ATTACHMENT_POST_ID = "memory-post-source-attachment-foreign";
const SECRET_OCR_POST_ID = "memory-post-source-attachment-secret";
const PENDING_ATTACHMENT_POST_ID = "memory-post-source-attachment-pending";
const BODYLESS_ATTACHMENT_POST_ID = "memory-post-source-attachment-bodyless";
const REACTED_POST_ID = "memory-post-source-reacted";
const UNREACTED_POST_ID = "memory-post-source-unreacted";
const SHIP_IT_EMOJI_ID = "memory-post-source-ship-it";
const OTHER_ORG_USER_ID = "memory-post-source-other-org-user";
const OTHER_ORG_MEMBER_ID = "memory-post-source-other-org-member";
const APP_POST_ID = "memory-post-source-app";
const AGENT_REPLY_POST_ID = "memory-post-source-agent-reply";
const EXTERNAL_POST_ID = "memory-post-source-external";
const EXTERNAL_ACTOR_ID = "memory-post-source-external-actor";
const CONNECTED_POST_ID = "memory-post-source-connected";
const CONNECTION_ENDED_POST_ID = "memory-post-source-connection-ended";
const CONNECTED_LINK_POST_ID = "memory-post-source-connected-link";
const DIGEST_ISSUE_URL = "https://linear.app/reintersect/issue/REI-123";
const INTERNAL_NOTE = "Our margin on the Rocicorp deal is thin.";
const UNDER_INTERNAL_NOTE = "Keep the discount off the table.";
const UNDER_AGENT_NOTE = "Noted, I will brief the sales team.";
const CURRENT_DATE = "2026-09-14";
const WRITTEN_AT = new Date("2026-09-13T09:00:00.000Z");
const EXTRACTED_AT = new Date("2026-09-14T09:00:00.000Z");
const EDITED_AT = new Date("2026-09-14T10:00:00.000Z");

const testLayer = Layer.mergeAll(AgentMemory.DefaultWithoutDependencies, WebPages.Default).pipe(
  Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedReply {
  readonly authorId: string;
  readonly content?: JSONContent;
  readonly internal?: boolean;
  readonly parentSortPath?: string;
  readonly sortPath: string;
  readonly text: string;
}

interface SeedPost {
  readonly content?: JSONContent;
  readonly postId: string;
  readonly replies: ReadonlyArray<SeedReply>;
}

const seedPost = Effect.fn("test.seedPost")(function* (options: SeedPost) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: options.postId,
      authorId: BRUNO_MEMBER_ID,
      content:
        options.content ?? doc("We ship the search rewrite on the last Thursday of September."),
      createdAt: WRITTEN_AT,
      teamId: ALL_HANDS_TEAM_ID,
      title: doc("Search rewrite ship date"),
      updatedAt: WRITTEN_AT,
    },
  });

  yield* Effect.forEach(
    options.replies,
    (reply) =>
      Effect.gen(function* () {
        const commentId = `${options.postId}-comment-${reply.sortPath}`;

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            authorId: reply.authorId,
            content: reply.content ?? doc(reply.text),
            createdAt: WRITTEN_AT,
            internal: reply.internal ?? false,
            postId: options.postId,
            updatedAt: WRITTEN_AT,
            ...(reply.parentSortPath === undefined
              ? {}
              : { repliesToId: `${options.postId}-comment-${reply.parentSortPath}` }),
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: `${options.postId}-event-${reply.sortPath}`,
            replyId: commentId,
            rootPostId: options.postId,
            sortPath: reply.sortPath,
          },
        });
      }),
    { concurrency: 1, discard: true },
  );

  return yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: options.postId },
    select: POST_SELECT,
  });
});

const imageNode = (assetId: string, fileName: string): JSONContent => ({
  type: "image",
  attrs: { id: assetId, src: `https://cdn.test/${fileName}`, title: fileName },
});

const bodyWithImage = (assetId: string, fileName: string, text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }, imageNode(assetId, fileName)],
});

interface SeedUpload {
  readonly caption?: string;
  readonly derivationRevision?: number;
  readonly extractedText?: string;
  readonly fileName: string;
  readonly id: string;
  readonly locationId: string;
  readonly memberId?: string;
  readonly mimeType?: string;
  readonly ocrText?: string;
  readonly uploadLocation: "Comment" | "Post";
  readonly withDerivative?: boolean;
}

const seedUpload = Effect.fn("test.seedUpload")(function* (options: SeedUpload) {
  const db = yield* PrismaService;

  yield* db.fileUpload.create({
    data: {
      id: options.id,
      bucket: "aphrodite",
      fileName: options.fileName,
      fileSize: 2048,
      locationId: options.locationId,
      memberId: options.memberId ?? BRUNO_MEMBER_ID,
      mimeType: options.mimeType ?? "image/png",
      objectUrl: `${REINTERSECT_ORG_ID}/uploads/${options.id}`,
      status: "Uploaded",
      uploadLocation: options.uploadLocation,
      ...(options.withDerivative === false
        ? {}
        : {
            derivative: {
              create: {
                caption: options.caption ?? "",
                derivationRevision: options.derivationRevision ?? 1,
                embeddingText: "",
                extractedText: options.extractedText ?? "",
                ocrText: options.ocrText ?? "",
              },
            },
          }),
    },
  });
});

const seedOtherOrgMember = Effect.fn("test.seedOtherOrgMember")(function* () {
  const db = yield* PrismaService;

  yield* db.user.create({
    data: {
      id: OTHER_ORG_USER_ID,
      email: "outsider@example.test",
      emailVerified: true,
      firstName: "Out",
      lastName: "Sider",
      name: "Out Sider",
    },
  });
  yield* db.member.create({
    data: {
      id: OTHER_ORG_MEMBER_ID,
      organizationId: SANDBOX_ORG_ID,
      role: "member",
      userId: OTHER_ORG_USER_ID,
    },
  });
});

const buildFirstWindow = Effect.fn("test.buildFirstWindow")(function* (postId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: postId },
    select: POST_SELECT,
  });
  const window = yield* loadPostMemoryWindow(postId);

  return yield* buildPostMemorySource({
    currentDate: CURRENT_DATE,
    events: window.events,
    includePost: window.includePost,
    post,
  });
});

describe("buildPostMemorySource", () => {
  it.effect(
    "marks a post promoted from a private channel as a private source",
    () =>
      Effect.gen(function* () {
        yield* seedSlackMemoryArchive;
        yield* seedSlackMemoryChannels(["C_OPS"]);

        const built = yield* buildFirstWindow(SLACK_MEMORY_POST_ID);

        expect(built.source.mode.privateSource).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks a post folded from a private channel as a private source",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSlackMemoryArchive;
        yield* seedPost({ postId: FIRST_RUN_POST_ID, replies: [] });
        yield* db.chatImportChannel.create({
          data: {
            importId: SLACK_MEMORY_IMPORT_ID,
            sourceChannelId: "C_FOLDED",
            name: "incident-42",
            isPrivate: true,
            decision: "fold",
            foldedPostId: FIRST_RUN_POST_ID,
          },
        });

        const built = yield* buildFirstWindow(FIRST_RUN_POST_ID);

        expect(built.source.mode.privateSource).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a post written in a public circle open",
    () =>
      Effect.gen(function* () {
        yield* makeCirclePublic(ALL_HANDS_TEAM_ID);
        yield* seedPost({ postId: FIRST_RUN_POST_ID, replies: [] });

        const built = yield* buildFirstWindow(FIRST_RUN_POST_ID);

        expect(built.source.mode.privateSource).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a post in a private circle to that circle and its people",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          postId: FIRST_RUN_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });

        const built = yield* buildFirstWindow(FIRST_RUN_POST_ID);

        expect(built.source.mode.privateSource).toBe(true);
        expect(built.scopes).toEqual([
          { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
        ]);
        expect(built.source.workspace.profile).toBeNull();
        expect(built.source.existingMemories.every(({ scope }) => scope.kind !== "workspace")).toBe(
          true,
        );
        expect(built.source.circles.map(({ handle }) => handle)).toEqual(["c1"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a post promoted from a public channel open",
    () =>
      Effect.gen(function* () {
        yield* seedSlackMemoryArchive;
        yield* seedSlackMemoryChannels([]);
        yield* makeCirclePublic(BRUNO_TEAM_ID);

        const built = yield* buildFirstWindow(SLACK_MEMORY_POST_ID);

        expect(built.source.mode.privateSource).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a person's own role facts from member scope and nothing else private",
    () =>
      Effect.gen(function* () {
        const agentMemory = yield* AgentMemory;
        const post = yield* seedPost({
          postId: "memory-post-source-profiles",
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });

        yield* agentMemory.profile.put({
          factsRevision: 1,
          model: null,
          promptVersion: "test",
          scope: { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
          summary: "Fabia is interviewing at Stripe next week.",
          summaryKind: "fallback",
        });

        const window = yield* loadPostMemoryWindow("memory-post-source-profiles");
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(built.source.peopleProfiles).toEqual([]);
        expect(built.scopes).toContainEqual({
          kind: "member",
          organizationId: REINTERSECT_ORG_ID,
          memberId: FABIA_MEMBER_ID,
        });
        const memberHandles = built.source.people.map(({ handle }) => handle);
        const memberMemories = built.source.existingMemories.filter(
          (memory) => memory.scope.kind === "member",
        );

        expect(
          memberMemories.every(
            (memory) =>
              memory.scope.kind === "member" &&
              memberHandles.includes(memory.scope.memberHandle) &&
              SUBJECT_ROLE_MEMORY_KINDS.some((kind) => kind === memory.kind),
          ),
        ).toBe(true);
        expect(built.source.existingMemories.some((memory) => memory.kind === "preference")).toBe(
          false,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "renders the post itself and every reply on the first run",
    () =>
      Effect.gen(function* () {
        yield* makeCirclePublic(ALL_HANDS_TEAM_ID);

        const post = yield* seedPost({
          postId: FIRST_RUN_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });
        const window = yield* loadPostMemoryWindow(FIRST_RUN_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(window.includePost).toBe(true);
        expect(window.expectedSortPath).toBeNull();
        expect(built.source.mode).toEqual({
          personalExtraction: false,
          sourceKind: "circle_conversation",
          privateSource: false,
        });
        expect(built.source.newMessages.map(({ handle }) => handle)).toEqual(["s1", "s2"]);
        expect(built.source.newMessages[0]?.text).toContain("Search rewrite ship date");
        expect(built.source.newMessages[0]).toMatchObject({ role: "person", context: false });
        expect(built.source.newMessages[1]?.text).toContain("QA needs two days");
        expect(built.source.priorMessages).toEqual([]);
        expect(built.source.repositories).toEqual([]);
        expect(built.source.identities.messageIds).toEqual([
          {
            handle: "s1",
            kind: "post",
            postId: FIRST_RUN_POST_ID,
            authorMemberId: BRUNO_MEMBER_ID,
          },
          {
            handle: "s2",
            kind: "reply",
            postId: FIRST_RUN_POST_ID,
            replyId: `${FIRST_RUN_POST_ID}-comment-a1`,
            authorMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(built.source.circles).toEqual([
          {
            handle: "c1",
            name: "All Hands",
            isPrimary: true,
            profile: expect.stringContaining("All Hands runs the launch"),
            bookmarks: expect.arrayContaining([
              { name: "Reintersect", href: "https://reintersect.com", folder: null },
              { name: "Handbook", href: "https://reintersect.com/docs", folder: "Team docs" },
            ]),
          },
        ]);
        expect(built.source.people.map(({ handle, isOwner }) => ({ handle, isOwner }))).toEqual([
          { handle: "m1", isOwner: true },
          { handle: "m2", isOwner: false },
        ]);
        expect(built.source.members[0]?.handle).toBe("m3");
        expect(built.source.members.map(({ handle }) => handle)).not.toContain("m1");
        expect(built.source.identities.members.map(({ handle }) => handle)).toEqual([
          "m1",
          "m2",
          ...built.source.members.map(({ handle }) => handle),
        ]);
        expect(built.scopes).toEqual([
          { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          { kind: "workspace", organizationId: REINTERSECT_ORG_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: FABIA_MEMBER_ID },
        ]);
        expect(built.advanceTo).toEqual({
          eventId: `${FIRST_RUN_POST_ID}-event-a1`,
          sortPath: "a1",
        });
        expect(built.truncated).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "renders app messages as system messages with no handle or provenance member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.appStream.create({
          data: { id: "memory-app-stream", teamId: ALL_HANDS_TEAM_ID, name: "GitHub" },
        });
        yield* db.actor.create({
          data: {
            id: "memory-app-actor",
            kind: "app",
            appStreamId: "memory-app-stream",
            personaKey: "",
          },
        });
        yield* db.teamMessageBoardPost.create({
          data: {
            id: APP_POST_ID,
            authorId: "memory-app-actor",
            appStreamId: "memory-app-stream",
            promotedAt: WRITTEN_AT,
            promotedByMemberId: FABIA_MEMBER_ID,
            content: doc("Pull request 42 opened: search rewrite."),
            createdAt: WRITTEN_AT,
            teamId: ALL_HANDS_TEAM_ID,
            title: doc("Search rewrite PR"),
            updatedAt: WRITTEN_AT,
          },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: `${APP_POST_ID}-comment-a1`,
            authorId: FABIA_MEMBER_ID,
            content: doc("I'll review it tomorrow."),
            createdAt: WRITTEN_AT,
            postId: APP_POST_ID,
            updatedAt: WRITTEN_AT,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: `${APP_POST_ID}-event-a1`,
            replyId: `${APP_POST_ID}-comment-a1`,
            rootPostId: APP_POST_ID,
            sortPath: "a1",
          },
        });

        const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: APP_POST_ID },
          select: POST_SELECT,
        });
        const window = yield* loadPostMemoryWindow(APP_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(built.source.newMessages.map(({ from, role }) => ({ from, role }))).toEqual([
          { from: null, role: "system" },
          { from: "m1", role: "person" },
        ]);
        expect(built.source.identities.messageIds).toEqual([
          { handle: "s1", kind: "post", postId: APP_POST_ID, authorMemberId: null },
          {
            handle: "s2",
            kind: "reply",
            postId: APP_POST_ID,
            replyId: `${APP_POST_ID}-comment-a1`,
            authorMemberId: FABIA_MEMBER_ID,
          },
        ]);
        expect(built.source.identities.members[0]).toEqual({
          handle: "m1",
          memberId: FABIA_MEMBER_ID,
        });
        expect(built.source.identities.members.map(({ handle }) => handle)).toEqual([
          "m1",
          ...built.source.members.map(({ handle }) => handle),
        ]);
        expect(built.source.people.map(({ handle, isOwner }) => ({ handle, isOwner }))).toEqual([
          { handle: "m1", isOwner: true },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "attributes an external reply to its organisation and gives it no member scope",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.teamConnection.create({
          data: { id: "memory-post-source-connection", status: "active" },
        });
        yield* db.teamConnectionPeer.create({
          data: {
            id: "memory-post-source-slack-peer",
            connectionId: "memory-post-source-connection",
            kind: "slack",
            role: "peer",
            status: "active",
            displayName: "Rocicorp",
          },
        });
        yield* db.actor.create({
          data: {
            id: EXTERNAL_ACTOR_ID,
            kind: "external",
            displayName: "Aaron Boodman",
            sourcePeerId: "memory-post-source-slack-peer",
            externalUserId: "U0AARON",
            externalWorkspaceName: "Rocicorp",
          },
        });

        const post = yield* seedPost({
          postId: EXTERNAL_POST_ID,
          replies: [
            {
              authorId: EXTERNAL_ACTOR_ID,
              sortPath: "a1",
              text: "We ship the sync fix on Friday.",
            },
          ],
        });
        const window = yield* loadPostMemoryWindow(EXTERNAL_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(built.source.newMessages.map(({ from, role }) => ({ from, role }))).toEqual([
          { from: "m1", role: "person" },
          { from: null, role: "person" },
        ]);
        expect(built.source.newMessages[1]?.text).toBe(
          "Author: Aaron Boodman (Rocicorp, via Slack)\n\nWe ship the sync fix on Friday.",
        );
        expect(built.source.identities.messageIds[1]).toEqual({
          handle: "s2",
          kind: "reply",
          postId: EXTERNAL_POST_ID,
          replyId: `${EXTERNAL_POST_ID}-comment-a1`,
          authorMemberId: null,
        });
        expect(built.source.people.map(({ handle }) => handle)).toEqual(["m1"]);
        expect(built.scopes.filter(({ kind }) => kind === "member")).toEqual([
          { kind: "member", organizationId: REINTERSECT_ORG_ID, memberId: BRUNO_MEMBER_ID },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "scrubs a secret out of a reply before the model reads it",
    () =>
      Effect.gen(function* () {
        const post = yield* seedPost({
          postId: SECRET_POST_ID,
          replies: [
            {
              authorId: FABIA_MEMBER_ID,
              sortPath: "a1",
              text: "Staging points at postgres://app:S3cr3tP4ss@db.internal:5432/staging for now.",
            },
          ],
        });
        const window = yield* loadPostMemoryWindow(SECRET_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });
        const reply = built.source.newMessages[1]?.text ?? "";

        expect(reply).not.toContain("S3cr3tP4ss");
        expect(reply).toContain("postgres://[value omitted]@");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the post as context and extracts only new replies afterwards",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedPost({
          postId: SECOND_RUN_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            {
              authorId: BRUNO_MEMBER_ID,
              sortPath: "a2",
              text: "Then we cut the branch on Monday.",
            },
          ],
        });

        yield* db.agentMemoryPostCursor.create({
          data: {
            postId: SECOND_RUN_POST_ID,
            lastExtractedEventId: `${SECOND_RUN_POST_ID}-event-a1`,
            lastExtractedSortPath: "a1",
            lastWindowHash: "stale-hash",
          },
        });

        const window = yield* loadPostMemoryWindow(SECOND_RUN_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(window.includePost).toBe(false);
        expect(window.expectedSortPath).toBe("a1");
        expect(window.unchanged).toBe(false);
        expect(built.source.newMessages).toHaveLength(1);
        expect(built.source.newMessages[0]?.text).toContain("cut the branch on Monday");
        expect(built.source.priorMessages.map(({ handle }) => handle)).toEqual(["p1"]);
        expect(built.source.priorMessages[0]?.text).toContain("Search rewrite ship date");
        expect(built.source.identities.messageIds).toEqual([
          {
            handle: "s1",
            kind: "reply",
            postId: SECOND_RUN_POST_ID,
            replyId: `${SECOND_RUN_POST_ID}-comment-a2`,
            authorMemberId: BRUNO_MEMBER_ID,
          },
        ]);
        expect(built.advanceTo).toEqual({
          eventId: `${SECOND_RUN_POST_ID}-event-a2`,
          sortPath: "a2",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("buildPostMemorySource agent replies", () => {
  it.effect(
    "never offers an agent reply as a memory source but still advances past it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        const post = yield* seedPost({
          postId: AGENT_REPLY_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            {
              authorId: CIRCLE_AGENT_ACTOR_ID,
              sortPath: "a2",
              text: "The search rewrite ships on the first Friday of October.",
            },
            {
              authorId: BRUNO_MEMBER_ID,
              sortPath: "a3",
              text: "Then we cut the branch on Monday.",
            },
          ],
        });
        const window = yield* loadPostMemoryWindow(AGENT_REPLY_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post,
        });

        expect(built.source.newMessages.map(({ text }) => text).join("\n")).not.toContain(
          "first Friday of October",
        );
        expect(
          built.source.identities.messageIds.flatMap((identity) =>
            identity.kind === "reply" ? [identity.replyId] : [],
          ),
        ).toEqual([`${AGENT_REPLY_POST_ID}-comment-a1`, `${AGENT_REPLY_POST_ID}-comment-a3`]);
        expect(built.advanceTo).toEqual({
          eventId: `${AGENT_REPLY_POST_ID}-event-a3`,
          sortPath: "a3",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

interface PostReplyOptions {
  readonly postId: string;
  readonly sortPath: string;
}

const commentIdOf = ({ postId, sortPath }: PostReplyOptions) => `${postId}-comment-${sortPath}`;

const extractedThrough = Effect.fn("test.extractedThrough")(function* ({
  postId,
  sortPath,
}: PostReplyOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemoryPostCursor.create({
    data: {
      postId,
      lastExtractedAt: EXTRACTED_AT,
      lastExtractedEventId: `${postId}-event-${sortPath}`,
      lastExtractedSortPath: sortPath,
      lastWindowHash: memoryWindowHash([{ id: `${postId}-event-${sortPath}` }]),
    },
  });
});

type FiledSource = "structurer" | "person";

const PLACEMENT_LOG_FIELDS = {
  structurer: { pass: "place", pipeline: "cascade", provider: "cascade", filing: "machine" },
  person: { pass: "correction", pipeline: "person", provider: "person", filing: "corrected" },
} as const;

interface FiledOptions extends PostReplyOptions {
  readonly at: Date;
  readonly source?: FiledSource;
}

const filedBy = Effect.fn("test.filedBy")(function* ({
  postId,
  sortPath,
  at,
  source = "structurer",
}: FiledOptions) {
  const db = yield* PrismaService;

  const messageId = commentIdOf({ postId, sortPath });
  const correctionId = yield* Effect.if(source === "person", {
    onTrue: () =>
      db.conversationCorrection
        .create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            kind: "move",
            messageIds: [messageId],
            toPostId: postId,
            createdAt: at,
          },
          select: { id: true },
        })
        .pipe(Effect.map(({ id }) => id)),
    onFalse: () => Effect.succeed(null),
  });

  yield* db.messagePlacementLog.create({
    data: {
      ...PLACEMENT_LOG_FIELDS[source],
      teamId: ALL_HANDS_TEAM_ID,
      messageId,
      requestKey: `${source}-${postId}-${sortPath}-${at.getTime()}`,
      role: "primary",
      contractVersion: "test",
      chosen: postId,
      outcome: "applied",
      source,
      correctionId,
      createdAt: at,
    },
  });
});

const placedAgain = Effect.fn("test.placedAgain")(function* (reply: PostReplyOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.update({
    where: { id: commentIdOf(reply) },
    data: { filing: "machine", updatedAt: EDITED_AT },
  });
});

const bumpReply = Effect.fn("test.bumpReply")(function* (reply: PostReplyOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.update({
    where: { id: commentIdOf(reply) },
    data: { updatedAt: EDITED_AT },
  });
});

const bumpPost = (postId: string) =>
  adjustPostCounts({ postId, commentDelta: 1, eventDelta: 0, activityAt: EDITED_AT });

interface AddReplyOptions extends PostReplyOptions {
  readonly text: string;
  readonly createdAt: Date;
  readonly authorId?: string;
  readonly parentSortPath?: string;
  readonly filing?: "explicit" | "machine" | "corrected";
}

const addReply = Effect.fn("test.addReply")(function* ({
  postId,
  sortPath,
  text,
  createdAt,
  authorId = FABIA_MEMBER_ID,
  parentSortPath,
  filing = "explicit",
}: AddReplyOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentIdOf({ postId, sortPath }),
      authorId,
      content: doc(text),
      createdAt,
      filing,
      postId,
      updatedAt: EDITED_AT,
      ...(parentSortPath === undefined
        ? {}
        : { repliesToId: commentIdOf({ postId, sortPath: parentSortPath }) }),
    },
  });
  yield* db.teamMessageBoardPostEvent.create({
    data: {
      id: `${postId}-event-${sortPath}`,
      replyId: commentIdOf({ postId, sortPath }),
      rootPostId: postId,
      sortPath,
    },
  });
});

interface AttachOptions extends Omit<AddReplyOptions, "filing"> {
  readonly source?: FiledSource;
}

const attachReply = Effect.fn("test.attachReply")(function* ({
  source = "structurer",
  ...reply
}: AttachOptions) {
  yield* addReply({ ...reply, filing: PLACEMENT_LOG_FIELDS[source].filing });
  yield* filedBy({ postId: reply.postId, sortPath: reply.sortPath, at: EDITED_AT, source });
});

const fileEach = (postId: string, sortPaths: ReadonlyArray<string>) =>
  Effect.forEach(sortPaths, (sortPath) => filedBy({ postId, sortPath, at: WRITTEN_AT }), {
    discard: true,
  });

const THREE_REPLIES: SeedPost["replies"] = [
  { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
  { authorId: BRUNO_MEMBER_ID, sortPath: "a2", text: "Then we cut on Monday." },
  { authorId: FABIA_MEMBER_ID, sortPath: "a3", text: "Monday works for QA." },
];

const sortPathsOf = (window: { readonly events: ReadonlyArray<{ readonly sortPath: string }> }) =>
  window.events.map(({ sortPath }) => sortPath);

describe("loadPostMemoryWindow", () => {
  it.effect(
    "re-reads a reply that was edited after the cursor passed it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPost({
          postId: EDITED_REPLY_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            {
              authorId: BRUNO_MEMBER_ID,
              sortPath: "a2",
              text: "Then we cut the branch on Monday.",
            },
          ],
        });
        yield* db.agentMemoryPostCursor.create({
          data: {
            postId: EDITED_REPLY_POST_ID,
            lastExtractedAt: EXTRACTED_AT,
            lastExtractedEventId: `${EDITED_REPLY_POST_ID}-event-a2`,
            lastExtractedSortPath: "a2",
            lastWindowHash: memoryWindowHash([{ id: `${EDITED_REPLY_POST_ID}-event-a2` }]),
          },
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: `${EDITED_REPLY_POST_ID}-comment-a2` },
          data: {
            content: doc("Then we cut the branch on Tuesday."),
            editedAt: EDITED_AT,
            updatedAt: EDITED_AT,
          },
        });

        const window = yield* loadPostMemoryWindow(EDITED_REPLY_POST_ID);

        expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a2"]);
        expect(window.windowHash).toBe(
          memoryWindowHash([{ id: `${EDITED_REPLY_POST_ID}-event-a2` }]),
        );
        expect(window.includePost).toBe(false);
        expect(window.expectedSortPath).toBe("a2");
        expect(window.unchanged).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "re-reads the post itself after its body was edited",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedPost({
          postId: EDITED_BODY_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });

        yield* db.agentMemoryPostCursor.create({
          data: {
            postId: EDITED_BODY_POST_ID,
            lastExtractedAt: EXTRACTED_AT,
            lastExtractedEventId: `${EDITED_BODY_POST_ID}-event-a1`,
            lastExtractedSortPath: "a1",
            lastWindowHash: memoryWindowHash([
              { id: EDITED_BODY_POST_ID },
              { id: `${EDITED_BODY_POST_ID}-event-a1` },
            ]),
          },
        });

        const edited = yield* db.teamMessageBoardPost.update({
          where: { id: EDITED_BODY_POST_ID },
          data: {
            content: doc("We ship the search rewrite in October."),
            editedAt: EDITED_AT,
            updatedAt: EDITED_AT,
          },
          select: POST_SELECT,
        });
        const window = yield* loadPostMemoryWindow(EDITED_BODY_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: window.events,
          includePost: window.includePost,
          post: edited,
        });

        expect(post.content).not.toEqual(edited.content);
        expect(window.includePost).toBe(true);
        expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a1"]);
        expect(window.expectedSortPath).toBe("a1");
        expect(window.unchanged).toBe(false);
        expect(built.source.newMessages[0]?.text).toContain("search rewrite in October");
        expect(built.source.priorMessages).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the cursor when a mirrored reply bumps the post's activity without an edit",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: BUMPED_POST_ID, replies: THREE_REPLIES });
        yield* extractedThrough({ postId: BUMPED_POST_ID, sortPath: "a2" });
        yield* bumpPost(BUMPED_POST_ID);

        const window = yield* loadPostMemoryWindow(BUMPED_POST_ID);

        expect(window.includePost).toBe(false);
        expect(sortPathsOf(window)).toEqual(["a3"]);
        expect(window.expectedSortPath).toBe("a2");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the cursor when a reply with no placement log has its updatedAt moved without an edit",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: BUMPED_REPLY_POST_ID, replies: THREE_REPLIES });
        yield* extractedThrough({ postId: BUMPED_REPLY_POST_ID, sortPath: "a3" });
        yield* bumpReply({ postId: BUMPED_REPLY_POST_ID, sortPath: "a1" });

        const window = yield* loadPostMemoryWindow(BUMPED_REPLY_POST_ID);

        expect(window.includePost).toBe(false);
        expect(window.events).toEqual([]);
        expect(window.expectedSortPath).toBe("a3");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "short circuits an untouched window that hashes to what was last extracted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPost({
          postId: SETTLED_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            {
              authorId: BRUNO_MEMBER_ID,
              sortPath: "a2",
              text: "Then we cut the branch on Monday.",
            },
          ],
        });
        yield* db.agentMemoryPostCursor.create({
          data: {
            postId: SETTLED_POST_ID,
            lastExtractedAt: EXTRACTED_AT,
            lastExtractedEventId: `${SETTLED_POST_ID}-event-a1`,
            lastExtractedSortPath: "a1",
            lastWindowHash: memoryWindowHash([{ id: `${SETTLED_POST_ID}-event-a2` }]),
          },
        });

        const window = yield* loadPostMemoryWindow(SETTLED_POST_ID);

        expect(window.events.map(({ sortPath }) => sortPath)).toEqual(["a2"]);
        expect(window.includePost).toBe(false);
        expect(window.unchanged).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads only the newly filed replies after the cursor when filing bumped the post",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          postId: APPENDED_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            { authorId: BRUNO_MEMBER_ID, sortPath: "a2", text: "Then we cut on Monday." },
          ],
        });
        yield* fileEach(APPENDED_POST_ID, ["a1", "a2"]);
        yield* extractedThrough({ postId: APPENDED_POST_ID, sortPath: "a2" });
        yield* attachReply({
          postId: APPENDED_POST_ID,
          sortPath: "a3",
          text: "Design signs off on Tuesday.",
          createdAt: EDITED_AT,
        });
        yield* bumpPost(APPENDED_POST_ID);

        const window = yield* loadPostMemoryWindow(APPENDED_POST_ID);

        expect(window.includePost).toBe(false);
        expect(sortPathsOf(window)).toEqual(["a3"]);
        expect(window.expectedSortPath).toBe("a2");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores a filing-only bump on a reply that was already in the conversation",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          postId: STAYING_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
            { authorId: BRUNO_MEMBER_ID, sortPath: "a2", text: "Then we cut on Monday." },
          ],
        });
        yield* fileEach(STAYING_POST_ID, ["a1", "a2"]);
        yield* extractedThrough({ postId: STAYING_POST_ID, sortPath: "a2" });
        yield* placedAgain({ postId: STAYING_POST_ID, sortPath: "a1" });
        yield* filedBy({ postId: STAYING_POST_ID, sortPath: "a1", at: EDITED_AT });
        yield* bumpPost(STAYING_POST_ID);

        const window = yield* loadPostMemoryWindow(STAYING_POST_ID);

        expect(window.includePost).toBe(false);
        expect(window.events).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the cursor when a machine-filed reply is touched again without a new filing",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: RETOUCHED_POST_ID, replies: THREE_REPLIES });
        yield* fileEach(RETOUCHED_POST_ID, ["a1", "a2", "a3"]);
        yield* extractedThrough({ postId: RETOUCHED_POST_ID, sortPath: "a3" });
        yield* placedAgain({ postId: RETOUCHED_POST_ID, sortPath: "a1" });

        const window = yield* loadPostMemoryWindow(RETOUCHED_POST_ID);

        expect(window.events).toEqual([]);
        expect(window.expectedSortPath).toBe("a3");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rewinds to just before an older message moved in behind the cursor, not to the root",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: MOVED_IN_POST_ID, replies: THREE_REPLIES });
        yield* fileEach(MOVED_IN_POST_ID, ["a1", "a2", "a3"]);
        yield* extractedThrough({ postId: MOVED_IN_POST_ID, sortPath: "a3" });
        yield* attachReply({
          postId: MOVED_IN_POST_ID,
          sortPath: "a2m",
          text: "Docs need a day too.",
          createdAt: WRITTEN_AT,
        });
        yield* bumpPost(MOVED_IN_POST_ID);

        const window = yield* loadPostMemoryWindow(MOVED_IN_POST_ID);

        expect(window.includePost).toBe(false);
        expect(sortPathsOf(window)).toEqual(["a2m", "a3"]);
        expect(window.unchanged).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rewinds to just before a message a person moved in behind the cursor",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: PERSON_MOVED_POST_ID, replies: THREE_REPLIES });
        yield* fileEach(PERSON_MOVED_POST_ID, ["a1", "a2", "a3"]);
        yield* extractedThrough({ postId: PERSON_MOVED_POST_ID, sortPath: "a3" });
        yield* attachReply({
          postId: PERSON_MOVED_POST_ID,
          sortPath: "a2m",
          text: "Docs need a day too.",
          createdAt: WRITTEN_AT,
          source: "person",
        });

        const window = yield* loadPostMemoryWindow(PERSON_MOVED_POST_ID);

        expect(window.includePost).toBe(false);
        expect(sortPathsOf(window)).toEqual(["a2m", "a3"]);
        expect(window.unchanged).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rewinds to just before a message a Connect mirror filed in behind the cursor",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: MIRROR_FILED_POST_ID, replies: THREE_REPLIES });
        yield* extractedThrough({ postId: MIRROR_FILED_POST_ID, sortPath: "a3" });
        yield* addReply({
          postId: MIRROR_FILED_POST_ID,
          sortPath: "a2m",
          text: "Docs need a day too.",
          createdAt: WRITTEN_AT,
          filing: "machine",
        });

        const window = yield* loadPostMemoryWindow(MIRROR_FILED_POST_ID);

        expect(sortPathsOf(window)).toEqual(["a2m", "a3"]);
        expect(window.unchanged).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rewinds to just before a new thread reply under a parent behind the cursor",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ postId: THREAD_REPLY_POST_ID, replies: THREE_REPLIES });
        yield* extractedThrough({ postId: THREAD_REPLY_POST_ID, sortPath: "a3" });
        yield* addReply({
          postId: THREAD_REPLY_POST_ID,
          sortPath: "a1b1",
          parentSortPath: "a1",
          text: "Two days is tight, but QA can do it.",
          createdAt: EDITED_AT,
        });

        const window = yield* loadPostMemoryWindow(THREAD_REPLY_POST_ID);

        expect(window.includePost).toBe(false);
        expect(sortPathsOf(window)).toEqual(["a1b1", "a2", "a3"]);
        expect(window.unchanged).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the cursor when Reintersect replies in a thread behind the cursor",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        yield* seedPost({ postId: AGENT_THREAD_POST_ID, replies: THREE_REPLIES });
        yield* extractedThrough({ postId: AGENT_THREAD_POST_ID, sortPath: "a3" });
        yield* addReply({
          postId: AGENT_THREAD_POST_ID,
          sortPath: "a1b1",
          parentSortPath: "a1",
          authorId: CIRCLE_AGENT_ACTOR_ID,
          text: "QA signed off on two days last sprint.",
          createdAt: EDITED_AT,
        });

        const window = yield* loadPostMemoryWindow(AGENT_THREAD_POST_ID);

        expect(window.events).toEqual([]);
        expect(window.expectedSortPath).toBe("a3");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the cursor after a person unfiles a reply out of the conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPost({ postId: UNFILED_OUT_POST_ID, replies: THREE_REPLIES });
        yield* fileEach(UNFILED_OUT_POST_ID, ["a1", "a2", "a3"]);
        yield* extractedThrough({ postId: UNFILED_OUT_POST_ID, sortPath: "a3" });
        yield* db.teamMessageBoardPostEvent.delete({
          where: { id: `${UNFILED_OUT_POST_ID}-event-a2` },
        });
        yield* db.teamMessageBoardPostComment.update({
          where: { id: commentIdOf({ postId: UNFILED_OUT_POST_ID, sortPath: "a2" }) },
          data: { postId: null, filing: "corrected", updatedAt: EDITED_AT },
        });

        const window = yield* loadPostMemoryWindow(UNFILED_OUT_POST_ID);

        expect(window.events).toEqual([]);
        expect(window.expectedSortPath).toBe("a3");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "re-reads the conversation from its root after a person renamed it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPost({
          postId: RENAMED_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });
        yield* extractedThrough({ postId: RENAMED_POST_ID, sortPath: "a1" });
        yield* db.conversationCorrection.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            kind: "rename",
            fromPostId: RENAMED_POST_ID,
            toPostId: RENAMED_POST_ID,
            fromTitle: "Search rewrite ship date",
            toTitle: "Search rewrite cutover",
            createdAt: EDITED_AT,
          },
        });

        const window = yield* loadPostMemoryWindow(RENAMED_POST_ID);

        expect(window.includePost).toBe(true);
        expect(sortPathsOf(window)).toEqual(["a1"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("buildPostMemorySource attachments", () => {
  it.effect(
    "appends the caption and the image text the derivative holds",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          content: bodyWithImage(
            "memory-post-asset-image",
            "checkout-500.png",
            "Checkout failed again this morning.",
          ),
          postId: ATTACHMENT_POST_ID,
          replies: [],
        });
        yield* seedUpload({
          caption: "A screenshot of the Stripe webhooks page showing a failed delivery.",
          fileName: "checkout-500.png",
          id: "memory-post-asset-image",
          locationId: ATTACHMENT_POST_ID,
          ocrText: "Failed delivery\n500 from the endpoint",
          uploadLocation: "Post",
        });

        const built = yield* buildFirstWindow(ATTACHMENT_POST_ID);
        const text = built.source.newMessages[0]?.text ?? "";

        expect(text).toContain("Checkout failed again this morning.");
        expect(text).toContain(MEMORY_ATTACHMENT_BLOCK_HEADER);
        expect(text).toContain('[image "checkout-500.png" asset:memory-post-asset-image]');
        expect(text).toContain(
          "caption: A screenshot of the Stripe webhooks page showing a failed delivery.",
        );
        expect(text).toContain("text in image: Failed delivery\n500 from the endpoint");
        expect(text).not.toContain("document text:");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores an upload bound to another location or another workspace",
    () =>
      Effect.gen(function* () {
        yield* seedOtherOrgMember();
        yield* seedPost({
          content: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Two attachments here." }] },
              imageNode("memory-post-asset-elsewhere", "elsewhere.png"),
              imageNode("memory-post-asset-foreign", "foreign.png"),
            ],
          },
          postId: FOREIGN_ATTACHMENT_POST_ID,
          replies: [],
        });
        yield* seedUpload({
          caption: "Bound to a comment that is not this post.",
          fileName: "elsewhere.png",
          id: "memory-post-asset-elsewhere",
          locationId: "memory-post-source-other-comment",
          uploadLocation: "Comment",
        });
        yield* seedUpload({
          caption: "Uploaded by someone in another workspace.",
          fileName: "foreign.png",
          id: "memory-post-asset-foreign",
          locationId: FOREIGN_ATTACHMENT_POST_ID,
          memberId: OTHER_ORG_MEMBER_ID,
          uploadLocation: "Post",
        });

        const built = yield* buildFirstWindow(FOREIGN_ATTACHMENT_POST_ID);
        const text = built.source.newMessages[0]?.text ?? "";

        expect(text).toContain("Two attachments here.");
        expect(text).not.toContain(MEMORY_ATTACHMENT_BLOCK_HEADER);
        expect(text).not.toContain("asset:memory-post-asset-elsewhere");
        expect(text).not.toContain("asset:memory-post-asset-foreign");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "scrubs a secret the image text carries before the model reads it",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          content: bodyWithImage(
            "memory-post-asset-secret",
            "connection.png",
            "Here is the staging connection screen.",
          ),
          postId: SECRET_OCR_POST_ID,
          replies: [],
        });
        yield* seedUpload({
          caption: "A terminal window.",
          fileName: "connection.png",
          id: "memory-post-asset-secret",
          locationId: SECRET_OCR_POST_ID,
          ocrText: "postgres://app:S3cr3tP4ss@db.internal:5432/staging",
          uploadLocation: "Post",
        });

        const built = yield* buildFirstWindow(SECRET_OCR_POST_ID);
        const text = built.source.newMessages[0]?.text ?? "";

        expect(text).toContain("text in image:");
        expect(text).not.toContain("S3cr3tP4ss");
        expect(text).toContain("postgres://[value omitted]@");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "renders the marker alone while the derivative is still pending",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          content: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "The charts are attached." }] },
              imageNode("memory-post-asset-pending", "pending.png"),
              imageNode("memory-post-asset-underived", "underived.png"),
            ],
          },
          postId: PENDING_ATTACHMENT_POST_ID,
          replies: [],
        });
        yield* seedUpload({
          caption: "Not derived yet.",
          derivationRevision: 0,
          fileName: "pending.png",
          id: "memory-post-asset-pending",
          locationId: PENDING_ATTACHMENT_POST_ID,
          ocrText: "Not derived yet either.",
          uploadLocation: "Post",
        });
        yield* seedUpload({
          fileName: "underived.png",
          id: "memory-post-asset-underived",
          locationId: PENDING_ATTACHMENT_POST_ID,
          uploadLocation: "Post",
          withDerivative: false,
        });

        const built = yield* buildFirstWindow(PENDING_ATTACHMENT_POST_ID);
        const text = built.source.newMessages[0]?.text ?? "";

        expect(text).toContain('[image "pending.png" asset:memory-post-asset-pending]');
        expect(text).toContain('[image "underived.png" asset:memory-post-asset-underived]');
        expect(text).not.toContain("caption:");
        expect(text).not.toContain("text in image:");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "still yields an entry for a reply whose body is only an attachment",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          postId: BODYLESS_ATTACHMENT_POST_ID,
          replies: [
            {
              authorId: FABIA_MEMBER_ID,
              content: {
                type: "doc",
                content: [{ type: "image", attrs: { id: "memory-post-asset-bodyless" } }],
              },
              sortPath: "a1",
              text: "",
            },
          ],
        });
        yield* seedUpload({
          caption: "The burndown chart for the week.",
          fileName: "burndown.png",
          id: "memory-post-asset-bodyless",
          locationId: `${BODYLESS_ATTACHMENT_POST_ID}-comment-a1`,
          uploadLocation: "Comment",
        });

        const built = yield* buildFirstWindow(BODYLESS_ATTACHMENT_POST_ID);
        const [, reply] = built.source.newMessages;

        expect(built.source.newMessages).toHaveLength(2);
        expect(reply?.text).toBe(
          [
            MEMORY_ATTACHMENT_BLOCK_HEADER,
            '[image "burndown.png" asset:memory-post-asset-bodyless]',
            "caption: The burndown chart for the week.",
          ].join("\n"),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("buildPostMemorySource reactions", () => {
  it.effect(
    "names reactors by handle, reads custom emoji through the legend, skips agent reactions and never moves the window hash",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const post = yield* seedPost({
          postId: REACTED_POST_ID,
          replies: [{ authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "Agreed :ship_it:" }],
        });
        const before = yield* loadPostMemoryWindow(REACTED_POST_ID);

        yield* db.customEmoji.create({
          data: {
            id: SHIP_IT_EMOJI_ID,
            organizationId: REINTERSECT_ORG_ID,
            name: "ship_it",
            activeName: "ship_it",
            image: `${REINTERSECT_ORG_ID}/emoji/ship_it.png`,
            meaning: "approved, ready to ship",
          },
        });
        yield* db.teamMessageBoardPostReaction.createMany({
          data: [
            ALL_HANDS_OWNER_TEAM_MEMBER_ID,
            ALL_HANDS_MEMBER_TEAM_MEMBER_ID,
            ALL_HANDS_ADMIN_TEAM_MEMBER_ID,
          ].map((createdByTeamMemberId, index) => ({
            createdAt: new Date(WRITTEN_AT.getTime() + index * 60_000),
            createdByTeamMemberId,
            emoji: "👍",
            postId: REACTED_POST_ID,
          })),
        });
        yield* db.teamMessageBoardPostCommentReaction.create({
          data: {
            commentId: `${REACTED_POST_ID}-comment-a1`,
            createdByTeamMemberId: ALL_HANDS_OWNER_TEAM_MEMBER_ID,
            emoji: `custom:${SHIP_IT_EMOJI_ID}`,
          },
        });
        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        yield* db.teamMessageBoardPostReaction.create({
          data: { actorId: CIRCLE_AGENT_ACTOR_ID, emoji: "👍", postId: REACTED_POST_ID },
        });
        yield* db.teamMessageBoardPostCommentReaction.create({
          data: {
            actorId: CIRCLE_AGENT_ACTOR_ID,
            commentId: `${REACTED_POST_ID}-comment-a1`,
            emoji: "🎉",
          },
        });

        const after = yield* loadPostMemoryWindow(REACTED_POST_ID);
        const built = yield* buildPostMemorySource({
          currentDate: CURRENT_DATE,
          events: after.events,
          includePost: after.includePost,
          post,
        });
        const austinHandle = built.source.identities.members.find(
          ({ memberId }) => memberId === AUSTIN_MEMBER_ID,
        )?.handle;

        expect(after.windowHash).toBe(before.windowHash);
        expect(austinHandle).toBeDefined();
        expect(built.source.members.map(({ handle }) => handle)).toContain(austinHandle);
        expect(built.source.newMessages[0]?.reactions).toEqual([
          { emoji: "👍", count: 3, by: ["m1", "m2", austinHandle] },
        ]);
        expect(built.source.newMessages[1]?.reactions).toEqual([
          { emoji: ":ship_it:", count: 1, by: ["m1"] },
        ]);
        expect(built.source.workspace.customEmoji).toEqual([
          { name: ":ship_it:", meaning: "approved, ready to ship" },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "adds neither reactions nor a legend to a post nobody reacted to",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          postId: UNREACTED_POST_ID,
          replies: [
            { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
          ],
        });

        const built = yield* buildFirstWindow(UNREACTED_POST_ID);

        expect(built.source.newMessages.every((message) => message.reactions === undefined)).toBe(
          true,
        );
        expect(built.source.workspace).not.toHaveProperty("customEmoji");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const PRICING_URL = "https://acme.test/pricing";
const PRICING_REF = webRef(normalizeLinkUrl(PRICING_URL));
const PRICING_PAGE_ID = "memory-post-source-pricing-page";

const seedPricingRecord = Effect.fn("test.seedPricingRecord")(function* () {
  const db = yield* PrismaService;

  yield* db.webPage.create({
    data: {
      id: PRICING_PAGE_ID,
      normalizedUrl: normalizeLinkUrl(PRICING_URL),
      url: PRICING_URL,
      status: "Ready",
      content: {
        create: {
          version: 1,
          text: "The Team plan costs $96 per seat per year.",
          source: "readability",
          truncated: false,
          fetchedAt: WRITTEN_AT,
        },
      },
    },
  });
  yield* db.connectorResource.create({
    data: {
      id: "memory-post-source-pricing",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: PRICING_REF,
      url: PRICING_URL,
      title: "Acme pricing",
      description: "Plans and prices for Acme Cloud.",
      details: {
        _tag: "web",
        version: 3,
        webPageId: PRICING_PAGE_ID,
        host: "acme.test",
        crawlStatus: "ready",
        siteName: "Acme",
      },
      syncedAt: WRITTEN_AT,
      webPageId: PRICING_PAGE_ID,
    },
  });
  yield* db.postResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: LINKED_POST_ID,
      provider: "Web",
      externalRef: PRICING_REF,
      boundBy: "post",
    },
  });
});

const pricingNode: JSONContent = {
  type: "externalReference",
  attrs: {
    provider: "web",
    identifier: normalizeLinkUrl(PRICING_URL),
    url: PRICING_URL,
    title: "Acme pricing",
  },
};

describe("buildPostMemorySource links", () => {
  it.effect(
    "appends the bound record and names it in the message identity",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "We move the design team onto the Team plan. " },
                  pricingNode,
                ],
              },
            ],
          },
          postId: LINKED_POST_ID,
          replies: [
            {
              authorId: FABIA_MEMBER_ID,
              content: {
                type: "doc",
                content: [{ type: "paragraph", content: [pricingNode] }],
              },
              sortPath: "a1",
              text: "",
            },
          ],
        });
        yield* seedPricingRecord();

        const built = yield* buildFirstWindow(LINKED_POST_ID);
        const [post, reply] = built.source.newMessages;
        const [postIdentity, replyIdentity] = built.source.identities.messageIds;
        const linked = postIdentity?.kind === "post" ? (postIdentity.linkedRecords ?? []) : [];

        expect(post?.text).toContain("We move the design team onto the Team plan.");
        expect(post?.text).toContain(MEMORY_LINK_BLOCK_HEADER);
        expect(post?.text).toContain(`Acme pricing (${PRICING_URL})\nkind: page\nsite: Acme`);
        expect(post?.text).toContain("excerpt: The Team plan costs $96 per seat per year.");
        expect(linked).toStrictEqual([
          {
            connectorResourceId: "memory-post-source-pricing",
            externalRef: PRICING_REF,
            externalUrl: PRICING_URL,
            text: expect.stringContaining("excerpt: The Team plan costs $96"),
          },
        ]);
        expect(post?.text).toContain(linked[0]?.text ?? "missing");
        expect(reply?.text).toContain(MEMORY_LINK_BLOCK_HEADER);
        expect(replyIdentity?.kind === "reply" ? replyIdentity.linkedRecords : []).toHaveLength(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the message and its identity alone without a bound record",
    () =>
      Effect.gen(function* () {
        yield* seedPost({
          content: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "Plan move. " }, pricingNode] },
            ],
          },
          postId: LINKED_POST_ID,
          replies: [],
        });

        const built = yield* buildFirstWindow(LINKED_POST_ID);
        const [identity] = built.source.identities.messageIds;

        expect(built.source.newMessages[0]?.text).not.toContain(MEMORY_LINK_BLOCK_HEADER);
        expect(identity).not.toHaveProperty("linkedRecords");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const connectAllHands = Effect.fn("test.connectAllHands")(function* (
  slackStatus: ConnectPeerStatus,
) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          { kind: "slack", role: "peer", status: slackStatus, displayName: "Rocicorp" },
        ],
      },
    },
  });
});

const moveCursor = Effect.fn("test.moveCursor")(function* (
  postId: string,
  advanceTo: { readonly eventId: string; readonly sortPath: string },
) {
  const db = yield* PrismaService;

  const cursor = {
    lastExtractedEventId: advanceTo.eventId,
    lastExtractedSortPath: advanceTo.sortPath,
    lastWindowHash: "stale-hash",
  };

  yield* db.agentMemoryPostCursor.upsert({
    where: { postId },
    create: { postId, ...cursor },
    update: cursor,
  });
});

const CONNECTED_THREAD: ReadonlyArray<SeedReply> = [
  { authorId: FABIA_MEMBER_ID, sortPath: "a1", text: "QA needs two days before that." },
  { authorId: BRUNO_MEMBER_ID, internal: true, sortPath: "a2", text: INTERNAL_NOTE },
  { authorId: FABIA_MEMBER_ID, parentSortPath: "a2", sortPath: "a2a1", text: UNDER_INTERNAL_NOTE },
  { authorId: BRUNO_MEMBER_ID, sortPath: "a3", text: "Then we cut the branch on Monday." },
  {
    authorId: CIRCLE_AGENT_ACTOR_ID,
    sortPath: "a4",
    text: "The search rewrite ships on the first Friday of October.",
  },
  { authorId: FABIA_MEMBER_ID, parentSortPath: "a4", sortPath: "a4a1", text: UNDER_AGENT_NOTE },
];

const nonMemberScopes = (scopes: ReadonlyArray<{ readonly kind: string }>) =>
  scopes.filter(({ kind }) => kind !== "member");

const messageText = ({ source }: { readonly source: MemoryExtractionSource }) =>
  source.newMessages.map(({ text }) => text).join("\n");

describe("buildPostMemorySource in a connected circle", () => {
  const circleScope = {
    kind: "circle",
    organizationId: REINTERSECT_ORG_ID,
    teamId: ALL_HANDS_TEAM_ID,
  };
  const workspaceScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

  it.effect(
    "keeps everything that stays in this workspace out of the circle's memory",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        yield* makeCirclePublic(ALL_HANDS_TEAM_ID);
        yield* connectAllHands("active");
        yield* seedPost({ postId: CONNECTED_POST_ID, replies: CONNECTED_THREAD });

        const shared = yield* buildFirstWindow(CONNECTED_POST_ID);

        expect(nonMemberScopes(shared.scopes)).toEqual([circleScope]);
        expect(shared.source.circles.map(({ handle }) => handle)).toEqual(["c1"]);
        expect(shared.source.circles[0]).not.toHaveProperty("bookmarks");
        expect(shared.source.workspace.profile).toBeNull();
        expect(
          shared.source.existingMemories.every(({ scope }) => scope.kind !== "workspace"),
        ).toBe(true);
        expect(messageText(shared)).toContain("QA needs two days");
        expect(messageText(shared)).not.toContain(INTERNAL_NOTE);
        expect(messageText(shared)).not.toContain(UNDER_INTERNAL_NOTE);
        expect(shared.advanceTo).toEqual({
          eventId: `${CONNECTED_POST_ID}-event-a1`,
          sortPath: "a1",
        });

        yield* moveCursor(CONNECTED_POST_ID, shared.advanceTo);

        const local = yield* buildFirstWindow(CONNECTED_POST_ID);

        expect(nonMemberScopes(local.scopes)).toEqual([workspaceScope]);
        expect(local.source.circles).toEqual([]);
        expect(local.source.identities.circleIds).toEqual([]);
        expect(local.source.workspace.profile).toContain("Reintersect builds a workspace");
        expect(local.source.existingMemories.every(({ scope }) => scope.kind !== "circle")).toBe(
          true,
        );
        expect(messageText(local)).toContain(INTERNAL_NOTE);
        expect(messageText(local)).toContain(UNDER_INTERNAL_NOTE);
        expect(messageText(local)).not.toContain("cut the branch");
        expect(local.advanceTo).toEqual({
          eventId: `${CONNECTED_POST_ID}-event-a2a1`,
          sortPath: "a2a1",
        });

        yield* moveCursor(CONNECTED_POST_ID, local.advanceTo);

        const sharedAgain = yield* buildFirstWindow(CONNECTED_POST_ID);

        expect(nonMemberScopes(sharedAgain.scopes)).toEqual([circleScope]);
        expect(sharedAgain.source.newMessages).toHaveLength(1);
        expect(messageText(sharedAgain)).toContain("cut the branch on Monday");
        expect(sharedAgain.advanceTo).toEqual({
          eventId: `${CONNECTED_POST_ID}-event-a4`,
          sortPath: "a4",
        });

        yield* moveCursor(CONNECTED_POST_ID, sharedAgain.advanceTo);

        const underAgent = yield* buildFirstWindow(CONNECTED_POST_ID);

        expect(nonMemberScopes(underAgent.scopes)).toEqual([workspaceScope]);
        expect(underAgent.source.circles).toEqual([]);
        expect(messageText(underAgent)).toContain(UNDER_AGENT_NOTE);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "extracts every reply into the circle again once no other peer is live",
    () =>
      Effect.gen(function* () {
        yield* makeCirclePublic(ALL_HANDS_TEAM_ID);
        yield* connectAllHands("revoked");
        yield* seedPost({
          postId: CONNECTION_ENDED_POST_ID,
          replies: CONNECTED_THREAD.slice(0, 4),
        });

        const built = yield* buildFirstWindow(CONNECTION_ENDED_POST_ID);

        expect(nonMemberScopes(built.scopes)).toEqual([circleScope, workspaceScope]);
        expect(built.source.circles.map(({ handle }) => handle)).toEqual(["c1"]);
        expect(built.source.workspace.profile).toContain("Reintersect builds a workspace");
        expect(messageText(built)).toContain(INTERNAL_NOTE);
        expect(messageText(built)).toContain(UNDER_INTERNAL_NOTE);
        expect(messageText(built)).toContain("cut the branch on Monday");
        expect(built.advanceTo).toEqual({
          eventId: `${CONNECTION_ENDED_POST_ID}-event-a3`,
          sortPath: "a3",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a connector's title and description out of a shared run but keeps the link",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const issueRef = Option.getOrThrow(parseConnectorResourceUrl(DIGEST_ISSUE_URL)).externalRef;

        yield* connectAllHands("active");
        yield* seedPost({
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "The digest moves, see " },
                  {
                    type: "text",
                    text: "the issue",
                    marks: [{ type: "link", attrs: { href: DIGEST_ISSUE_URL } }],
                  },
                ],
              },
            ],
          },
          postId: CONNECTED_LINK_POST_ID,
          replies: [],
        });
        yield* db.connectorResource.create({
          data: {
            id: "memory-post-source-digest-issue",
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalRef: issueRef,
            url: DIGEST_ISSUE_URL,
            title: "Move the digest window to Friday",
            description: "Finance signed off the Friday window.",
            details: { _tag: "linear", identifier: "REI-123" },
            syncedAt: WRITTEN_AT,
          },
        });
        yield* db.postResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: CONNECTED_LINK_POST_ID,
            provider: "Linear",
            externalRef: issueRef,
            boundBy: "post",
          },
        });

        const built = yield* buildFirstWindow(CONNECTED_LINK_POST_ID);
        const text = messageText(built);

        expect(text).toContain(MEMORY_LINK_BLOCK_HEADER);
        expect(text).toContain(`(${DIGEST_ISSUE_URL})`);
        expect(text).not.toContain("Move the digest window to Friday");
        expect(text).not.toContain("Finance signed off");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  connectViewReferenceKey,
  githubPullRequestRef,
  parseWebReferenceUrl,
  webRef,
} from "@reintersect/effect/schema";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { loadSharedReferenceWhy } from "#referenceContext/sharedWhy";

const POST_ID = "shared-why-post";
const REPLY_ID = "shared-why-reply";
const CHAT_MESSAGE_ID = "shared-why-chat-message";
const PAGE_URL = "https://docs.bullmq.io/guide/workers/stalled-jobs";
const PAGE_IDENTIFIER = Option.getOrThrow(
  Option.fromNullable(parseWebReferenceUrl(PAGE_URL)),
).identifier;
const PAGE_REF = webRef(PAGE_IDENTIFIER);
const PR_URL = "https://github.com/reintersect/reintersect/pull/7";
const PR_REF = githubPullRequestRef({ repositoryFullName: "reintersect/reintersect", number: 7 });
const OLD_URL = "https://github.com/reintersect/reintersect/pull/8";
const OLD_REF = githubPullRequestRef({ repositoryFullName: "reintersect/reintersect", number: 8 });

const PAGE = {
  provider: "web",
  identifier: PAGE_IDENTIFIER,
  url: PAGE_URL,
  title: "Stalled jobs",
} satisfies ExternalReferenceAttrs;
const PULL_REQUEST = {
  provider: "github",
  identifier: "reintersect/reintersect#7",
  url: PR_URL,
  title: "Fix the stall",
} satisfies ExternalReferenceAttrs;
const OLD_PULL_REQUEST = {
  provider: "github",
  identifier: "reintersect/reintersect#8",
  url: OLD_URL,
  title: "Older change",
} satisfies ExternalReferenceAttrs;

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedLineOptions {
  readonly externalRef: string;
  readonly hostKey: string;
  readonly crossable: boolean;
  readonly provider: "Web" | "Github";
  readonly status: "ready" | "skipped";
}

const seedLine = Effect.fn("test.seedSharedLine")(function* ({
  externalRef,
  hostKey,
  crossable,
  provider,
  status,
}: SeedLineOptions) {
  const db = yield* PrismaService;

  yield* db.referenceContext.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: POST_ID,
      commentId: hostKey === "post" ? null : hostKey,
      hostKey,
      provider,
      externalRef,
      status,
      line: `Line for ${externalRef}`,
      quote: "A verbatim span.",
      crossable,
    },
  });
});

const seedThread = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Queue stalls"),
      content: doc("The digest queue stalls."),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: { id: REPLY_ID, postId: POST_ID, authorId: BRUNO_MEMBER_ID, content: doc("Also.") },
  });
  yield* Effect.forEach(
    [
      { externalRef: PAGE_REF, provider: "Web" as const, url: PAGE_URL },
      { externalRef: PR_REF, provider: "Github" as const, url: PR_URL },
      { externalRef: OLD_REF, provider: "Github" as const, url: OLD_URL },
    ],
    ({ externalRef, provider, url }) =>
      db.connectorResource.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider,
          externalRef,
          url,
          title: "A record",
          description: "",
          details: {},
          syncedAt: new Date(),
        },
      }),
    { discard: true },
  );
});

describe("loadSharedReferenceWhy", () => {
  it.effect(
    "keys a host's shareable lines like the viewer, with a quote only for a web page",
    () =>
      Effect.gen(function* () {
        yield* seedThread;
        yield* seedLine({
          externalRef: PAGE_REF,
          hostKey: "post",
          crossable: true,
          provider: "Web",
          status: "ready",
        });
        yield* seedLine({
          externalRef: PR_REF,
          hostKey: "post",
          crossable: true,
          provider: "Github",
          status: "ready",
        });
        yield* seedLine({
          externalRef: OLD_REF,
          hostKey: "post",
          crossable: false,
          provider: "Github",
          status: "ready",
        });

        const why = yield* loadSharedReferenceWhy({
          commentId: null,
          postId: POST_ID,
          references: [PAGE, PULL_REQUEST, OLD_PULL_REQUEST],
        });

        expect(why).toStrictEqual({
          [connectViewReferenceKey(PAGE)]: {
            line: `Line for ${PAGE_REF}`,
            quote: "A verbatim span.",
          },
          [connectViewReferenceKey(PULL_REQUEST)]: { line: `Line for ${PR_REF}`, quote: null },
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "reads only the host message's own ready lines",
    () =>
      Effect.gen(function* () {
        yield* seedThread;
        yield* seedLine({
          externalRef: PAGE_REF,
          hostKey: REPLY_ID,
          crossable: true,
          provider: "Web",
          status: "ready",
        });
        yield* seedLine({
          externalRef: PR_REF,
          hostKey: "post",
          crossable: true,
          provider: "Github",
          status: "skipped",
        });

        const onPost = yield* loadSharedReferenceWhy({
          commentId: null,
          postId: POST_ID,
          references: [PAGE, PULL_REQUEST],
        });
        const onReply = yield* loadSharedReferenceWhy({
          commentId: REPLY_ID,
          postId: POST_ID,
          references: [PAGE],
        });

        expect(onPost).toStrictEqual({});
        expect(Object.keys(onReply)).toStrictEqual([connectViewReferenceKey(PAGE)]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "reads an unfiled chat message's line by the message alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedThread;
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: CHAT_MESSAGE_ID,
            postId: null,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            content: doc("Look at this page on stalls."),
          },
        });
        yield* db.referenceContext.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            postId: null,
            commentId: CHAT_MESSAGE_ID,
            hostKey: CHAT_MESSAGE_ID,
            provider: "Web",
            externalRef: PAGE_REF,
            status: "ready",
            line: `Line for ${PAGE_REF}`,
            quote: "A verbatim span.",
            crossable: true,
          },
        });

        const why = yield* loadSharedReferenceWhy({
          commentId: CHAT_MESSAGE_ID,
          postId: null,
          references: [PAGE],
        });

        expect(why).toStrictEqual({
          [connectViewReferenceKey(PAGE)]: {
            line: `Line for ${PAGE_REF}`,
            quote: "A verbatim span.",
          },
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

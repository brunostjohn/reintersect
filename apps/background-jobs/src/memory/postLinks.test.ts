import type { QuoteAttrs, QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  DECISION_DEMO_POST_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
} from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { bindPostLinks, loadPostLinkSource } from "#memory/postLinks";

const POST_ID = "quote-links-post";

const REPLY_ID = "quote-links-reply";

const QUOTED_REPLY_ID = "quote-links-quoted-reply";

const SHARED_CALL_ID = "quote-links-shared-call";

const SHARE_TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const testLayer = createAllDbsLayer({ seed: true });

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const quote = (source: QuoteSource): JSONContent => {
  const attrs: QuoteAttrs = {
    source,
    anchor: { exact: "the quoted words", prefix: "", suffix: "", start: 0 },
  };

  return { type: "quote", attrs, content: [paragraph("the quoted words")] };
};

const linked = (text: string, href: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text, marks: [{ type: "link", attrs: { href } }] }],
});

const seedSharedCall = Effect.fn("test.seedSharedCall")(function* () {
  const db = yield* PrismaService;

  yield* db.call.create({
    data: {
      id: SHARED_CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      createdById: BRUNO_MEMBER_ID,
      status: "ended",
      processingStatus: "ready",
      summary: {
        schemaVersion: 2,
        headline: "The retro",
        overview: { text: "The retro", cites: ["s0"] },
        purposes: ["sync"],
        counterpart: null,
        nextSteps: [],
        topics: [],
      },
      shareToken: "quote-links-join-token",
      roomName: `call_${SHARED_CALL_ID}`,
      recapShareToken: SHARE_TOKEN,
    },
  });
});

const seedPost = Effect.fn("test.seedPost")(function* (content: JSONContent) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc(paragraph("Picking up the launch thread")),
      content,
    },
  });
});

interface SeedReplyOptions {
  readonly content: JSONContent;
  readonly id: string;
  readonly postId: string;
}

const seedReply = Effect.fn("test.seedReply")(function* ({
  content,
  id,
  postId,
}: SeedReplyOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: { id, postId, authorId: BRUNO_MEMBER_ID, content },
  });
});

const bind = Effect.fn("test.bind")(function* () {
  const source = yield* loadPostLinkSource(POST_ID);

  yield* bindPostLinks(Option.getOrThrow(source));
});

const boundLinks = Effect.fn("test.boundLinks")(function* () {
  const db = yield* PrismaService;

  return yield* db.postLink.findMany({
    where: { fromPostId: POST_ID, kind: "mention" },
    select: { organizationId: true, toPostId: true, source: true },
    orderBy: { toPostId: "asc" },
  });
});

describe("bindPostLinks quotes", () => {
  it.effect(
    "links a conversation the post body quotes",
    () =>
      Effect.gen(function* () {
        yield* seedPost(
          doc(
            paragraph("As the retro said"),
            quote({ kind: "post", id: ALL_HANDS_LAUNCH_RETRO_POST_ID }),
          ),
        );

        yield* bind();

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links the conversation a call quote came from",
    () =>
      Effect.gen(function* () {
        yield* seedPost(
          doc(
            quote({
              kind: "call",
              id: "quote-links-call",
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              fromSeq: 2,
              toSeq: 3,
              startMs: 6000,
              spokenAt: 1_790_000_006_000,
            }),
          ),
        );

        yield* bind();

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links the conversation a call summary quote came from",
    () =>
      Effect.gen(function* () {
        yield* seedPost(
          doc(
            quote({
              kind: "callSummary",
              id: "quote-links-call",
              postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
              teamSlug: "all-hands",
              target: { _tag: "nextStep", index: 0 },
            }),
          ),
        );

        yield* bind();

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links the conversation a pasted call recap link belongs to",
    () =>
      Effect.gen(function* () {
        yield* seedPost(
          doc(
            linked(
              "the retro call",
              `${appUrl}/circles/all-hands/conversation/${ALL_HANDS_LAUNCH_RETRO_POST_ID}/call/call_x/summary?segment=4`,
            ),
          ),
        );

        yield* bind();

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links the conversation behind a share link whose call is in the workspace",
    () =>
      Effect.gen(function* () {
        yield* seedSharedCall();
        yield* seedPost(doc(paragraph("No links up here")));
        yield* seedReply({
          id: REPLY_ID,
          postId: POST_ID,
          content: doc(
            linked("the recap", `https://shared.reintersect.com/call/${SHARE_TOKEN}?segment=2`),
          ),
        });

        yield* bind();

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            source: "reply",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links nothing for a share link that no call answers",
    () =>
      Effect.gen(function* () {
        yield* seedPost(
          doc(linked("a recap", `https://shared.reintersect.com/call/${SHARE_TOKEN}`)),
        );

        yield* bind();

        expect(yield* boundLinks()).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links the conversation behind a reply that a reply quotes",
    () =>
      Effect.gen(function* () {
        yield* seedReply({
          id: QUOTED_REPLY_ID,
          postId: DECISION_DEMO_POST_ID,
          content: doc(paragraph("the quoted words")),
        });
        yield* seedPost(doc(paragraph("No quotes up here")));
        yield* seedReply({
          id: REPLY_ID,
          postId: POST_ID,
          content: doc(quote({ kind: "reply", id: QUOTED_REPLY_ID }), paragraph("Agreed")),
        });

        yield* bind();

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: DECISION_DEMO_POST_ID,
            source: "reply",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never links a quoted conversation in a circle the author cannot open",
    () =>
      Effect.gen(function* () {
        yield* seedPost(doc(quote({ kind: "post", id: FABIA_ONLY_MENTION_VISUAL_POST_ID })));

        yield* bind();

        expect(yield* boundLinks()).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the link once an edit removes the quote",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedPost(doc(quote({ kind: "post", id: ALL_HANDS_LAUNCH_RETRO_POST_ID })));
        yield* bind();

        expect(yield* boundLinks()).toHaveLength(1);

        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { content: doc(paragraph("Nothing quoted any more")) },
        });
        yield* bind();

        expect(yield* boundLinks()).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

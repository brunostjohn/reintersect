import type { QuoteSource } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  DECISION_DEMO_POST_ID,
  PrismaService,
} from "@reintersect/database";
import { ALL_HANDS_MENTION_VISUAL_COMMENT_ID, FABIA_TEAM_ID } from "@reintersect/database/seedIds";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
} from "@reintersect/zero/test";
import { Effect } from "effect";
import { attributeQuotes } from "#memory/quoteAttribution";

const POST_ID = "quote-attribution-post";

const REPLY_ID = "quote-attribution-reply";

const PRIVATE_POST_ID = "quote-attribution-private-post";

const PRIVATE_REPLY_ID = "quote-attribution-private-reply";

const RETRO_TITLE = "Launch retro: what we should keep for the next release";

const DEMO_TITLE = "Patterns from the first ten onboarding calls";

const testLayer = createAllDbsLayer({ seed: true });

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const quoteOf = (attrs: Record<string, unknown>): JSONContent => ({
  type: "quote",
  attrs,
  content: [paragraph("the quoted words")],
});

const quote = (source: QuoteSource) =>
  quoteOf({ source, anchor: { exact: "the quoted words", prefix: "", suffix: "", start: 0 } });

const attributed = (caption: string): JSONContent => ({
  type: "blockquote",
  content: [paragraph(caption), paragraph("the quoted words")],
});

const seedConversation = Effect.fn("test.seedConversation")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc(paragraph("Picking up the launch thread")),
      content: doc(paragraph("Where do we land?")),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: REPLY_ID,
      postId: POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: doc(paragraph("the quoted words")),
    },
  });
});

const seedPrivateConversation = Effect.fn("test.seedPrivateConversation")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: PRIVATE_POST_ID,
      teamId: FABIA_TEAM_ID,
      authorId: FABIA_MEMBER_ID,
      title: doc(paragraph("Salary bands for next year")),
      content: doc(paragraph("the quoted words")),
    },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: PRIVATE_REPLY_ID,
      postId: PRIVATE_POST_ID,
      authorId: FABIA_MEMBER_ID,
      content: doc(paragraph("the quoted words")),
    },
  });
});

interface SeedUploadOptions {
  readonly id: string;
  readonly uploadLocation: "Comment" | null;
  readonly locationId: string | null;
}

const seedUpload = Effect.fn("test.seedUpload")(function* ({
  id,
  uploadLocation,
  locationId,
}: SeedUploadOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.create({
    data: {
      id,
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      bucket: "mux",
      objectUrl: "mux/demo.mp4",
      status: "Uploaded",
      uploadLocation,
      locationId,
    },
  });
});

const videoSource = (id: string): QuoteSource => ({
  kind: "video",
  id,
  timeMs: 42_000,
  label: "Demo",
});

const attributeOne = Effect.fn("test.attributeOne")(function* (source: QuoteSource) {
  yield* seedConversation();

  const content = doc(paragraph("As said"), quote(source), paragraph("Agreed."));

  return yield* attributeQuotes({ content, postId: POST_ID });
});

describe("attributeQuotes", () => {
  it.effect(
    "names the author of a reply in the same conversation",
    () =>
      Effect.gen(function* () {
        expect(yield* attributeOne({ kind: "reply", id: REPLY_ID })).toEqual(
          doc(
            paragraph("As said"),
            attributed("Quoting Fabia Becaus's reply:"),
            paragraph("Agreed."),
          ),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "names the author and conversation of a reply elsewhere",
    () =>
      Effect.gen(function* () {
        const result = yield* attributeOne({
          kind: "reply",
          id: ALL_HANDS_MENTION_VISUAL_COMMENT_ID,
        });

        expect(result.content?.[1]).toEqual(
          attributed(`Quoting Fabia Becaus's reply in "${RETRO_TITLE}":`),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "names the author and title of a post elsewhere",
    () =>
      Effect.gen(function* () {
        const result = yield* attributeOne({ kind: "post", id: DECISION_DEMO_POST_ID });

        expect(result.content?.[1]).toEqual(
          attributed(`Quoting Bruno St John's post "${DEMO_TITLE}":`),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "names the author of the post quoted inside its own replies",
    () =>
      Effect.gen(function* () {
        const result = yield* attributeOne({ kind: "post", id: POST_ID });

        expect(result.content?.[1]).toEqual(attributed("Quoting Bruno St John's post:"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "hides the title of a reply from a private circle the quoting post is not in",
    () =>
      Effect.gen(function* () {
        yield* seedPrivateConversation();

        const result = yield* attributeOne({ kind: "reply", id: PRIVATE_REPLY_ID });

        expect(result.content?.[1]).toEqual(
          attributed("Quoting Fabia Becaus's reply in another conversation:"),
        );
        expect(JSON.stringify(result)).not.toContain("Salary bands");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "hides the title of a post from a private circle the quoting post is not in",
    () =>
      Effect.gen(function* () {
        yield* seedPrivateConversation();

        const result = yield* attributeOne({ kind: "post", id: PRIVATE_POST_ID });

        expect(result.content?.[1]).toEqual(
          attributed("Quoting Fabia Becaus's post in another conversation:"),
        );
        expect(JSON.stringify(result)).not.toContain("Salary bands");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "attributes a video quote to the author of the reply holding the upload",
    () =>
      Effect.gen(function* () {
        yield* seedConversation();
        yield* seedUpload({
          id: "quote-attribution-video",
          uploadLocation: "Comment",
          locationId: REPLY_ID,
        });

        const result = yield* attributeQuotes({
          content: doc(quote(videoSource("quote-attribution-video"))),
          postId: POST_ID,
        });

        expect(result).toEqual(doc(attributed("Quoting Fabia Becaus's video at 0:42:")));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the generic caption for a video that is not on a post or reply",
    () =>
      Effect.gen(function* () {
        yield* seedConversation();
        yield* seedUpload({
          id: "quote-attribution-loose-video",
          uploadLocation: null,
          locationId: null,
        });

        const result = yield* attributeQuotes({
          content: doc(quote(videoSource("quote-attribution-loose-video"))),
          postId: POST_ID,
        });

        expect(result).toEqual(doc(attributed("Quoting the video at 0:42:")));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the call caption for a call quote, whose turns already name the speakers",
    () =>
      Effect.gen(function* () {
        const result = yield* attributeOne({
          kind: "call",
          id: "quote-attribution-call",
          postId: POST_ID,
          fromSeq: 1,
          toSeq: 1,
          startMs: 42_000,
          spokenAt: 1_790_000_042_000,
        });

        expect(result).toEqual(
          doc(paragraph("As said"), attributed("Quoting the call at 0:42:"), paragraph("Agreed.")),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the call chat caption for a call message quote, which names its author",
    () =>
      Effect.gen(function* () {
        const result = yield* attributeOne({
          kind: "callMessage",
          id: "quote-attribution-call-message",
          callId: "quote-attribution-call",
          postId: POST_ID,
          teamSlug: "all-hands",
          authorName: "Ada Lovelace",
          sentAt: 1_790_000_042_000,
        });

        expect(result).toEqual(
          doc(
            paragraph("As said"),
            attributed("Quoting Ada Lovelace in the call chat:"),
            paragraph("Agreed."),
          ),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the call summary caption for a call summary quote",
    () =>
      Effect.gen(function* () {
        const result = yield* attributeOne({
          kind: "callSummary",
          id: "quote-attribution-call",
          postId: POST_ID,
          teamSlug: "all-hands",
          target: { _tag: "overview" },
        });

        expect(result).toEqual(
          doc(paragraph("As said"), attributed("Quoting the call summary:"), paragraph("Agreed.")),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "falls back to the generic caption for a deleted source",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedConversation();
        yield* db.teamMessageBoardPostComment.delete({ where: { id: REPLY_ID } });

        const result = yield* attributeQuotes({
          content: doc(
            quote({ kind: "reply", id: REPLY_ID }),
            quote({ kind: "post", id: ALL_HANDS_LAUNCH_RETRO_POST_ID }),
            quoteOf({ source: { kind: "reply" } }),
          ),
          postId: POST_ID,
        });

        expect(result).toEqual(
          doc(
            attributed("Quoting a reply:"),
            attributed(`Quoting Fabia Becaus's post "${RETRO_TITLE}":`),
            attributed("Quoting:"),
          ),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "returns content without quotes untouched",
    () =>
      Effect.gen(function* () {
        const content = doc(paragraph("No quotes here."));

        expect(yield* attributeQuotes({ content, postId: POST_ID })).toBe(content);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

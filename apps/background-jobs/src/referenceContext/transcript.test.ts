import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
} from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import {
  buildContextTranscript,
  REFERENCE_CONTEXT_TRANSCRIPT_MAX_CHARS,
  renderContextTranscript,
} from "#referenceContext/transcript";

const filler = (length: number) => "x".repeat(length);

const HOST_REPLY = { author: "Devin", body: "the link message", sharesLink: true };

const POST_ID = "context-transcript-post";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const linkDoc = (text: string, href: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text },
        { type: "text", text: href, marks: [{ type: "link", attrs: { href } }] },
      ],
    },
  ],
});

describe("buildContextTranscript", () => {
  it("marks the opening message when it shares the link", () => {
    const transcript = buildContextTranscript({
      opening: { author: "Emily", body: "the post body", sharesLink: true },
      replies: [{ author: "Ana", body: "a reply", sharesLink: false }],
      title: "Queue stalls",
    });

    expect(transcript).toBe(
      "Title: Queue stalls\n\nEmily (this message shares the link): the post body\n\nAna: a reply",
    );
  });

  it("drops the oldest replies first and keeps the opening and the host message whole", () => {
    const transcript = buildContextTranscript({
      opening: { author: "Emily", body: filler(9000), sharesLink: false },
      replies: [
        { author: "Ana", body: filler(5000), sharesLink: false },
        { author: "Ben", body: filler(5000), sharesLink: false },
        HOST_REPLY,
      ],
      title: "Queue stalls",
    });

    expect(transcript.startsWith("Title: Queue stalls")).toBe(true);
    expect(transcript).toContain(`Emily: ${filler(9000)}`);
    expect(transcript).toContain("Devin (this message shares the link): the link message");
    expect(transcript).toContain("Ben: ");
    expect(transcript).not.toContain("Ana: ");
    expect(transcript.length).toBeLessThanOrEqual(REFERENCE_CONTEXT_TRANSCRIPT_MAX_CHARS);
  });

  it("trims the opening body from its end when the kept messages alone overflow", () => {
    const transcript = buildContextTranscript({
      opening: { author: "Emily", body: filler(20_000), sharesLink: false },
      replies: [HOST_REPLY],
      title: "Queue stalls",
    });

    expect(transcript.length).toBe(REFERENCE_CONTEXT_TRANSCRIPT_MAX_CHARS);
    expect(transcript.startsWith("Title: Queue stalls")).toBe(true);
    expect(transcript.endsWith("Devin (this message shares the link): the link message")).toBe(
      true,
    );
  });

  it("keeps every reply when the transcript fits", () => {
    const transcript = buildContextTranscript({
      opening: { author: "Emily", body: "the post body", sharesLink: false },
      replies: [
        { author: "Ana", body: "first", sharesLink: false },
        { author: "Ben", body: "second", sharesLink: false },
        HOST_REPLY,
      ],
      title: "Queue stalls",
    });

    expect(transcript).toBe(
      [
        "Title: Queue stalls",
        "Emily: the post body",
        "Ana: first",
        "Ben: second",
        "Devin (this message shares the link): the link message",
      ].join("\n\n"),
    );
  });
});

const seedThread = Effect.fn("test.seedContextThread")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Queue stalls"),
      content: doc("The digest queue stalls every night around two."),
    },
  });
  yield* Effect.forEach(
    [
      { id: "reply-b", sortPath: "b", authorId: FABIA_MEMBER_ID, content: doc("Seen it too.") },
      {
        id: "reply-c",
        sortPath: "c",
        authorId: FABIA_MEMBER_ID,
        content: linkDoc("This write-up explains the lock. ", "https://example.com/locks"),
      },
      { id: "reply-a", sortPath: "a", authorId: BRUNO_MEMBER_ID, content: doc("First reply.") },
      { id: "reply-d", sortPath: "d", authorId: BRUNO_MEMBER_ID, content: doc("Later reply.") },
    ],
    ({ authorId, content, id, sortPath }) =>
      Effect.gen(function* () {
        yield* db.teamMessageBoardPostComment.create({
          data: { id, authorId, content, postId: POST_ID },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: { id: `${id}-event`, replyId: id, rootPostId: POST_ID, sortPath },
        });
      }),
    { discard: true },
  );
});

describe("renderContextTranscript", () => {
  it.effect(
    "renders the thread in view order up to the host reply and its prose",
    () =>
      Effect.gen(function* () {
        yield* seedThread();

        const rendered = Option.getOrThrow(
          yield* renderContextTranscript({ hostKey: "reply-c", postId: POST_ID }),
        );

        expect(rendered.transcript).toBe(
          [
            "Title: Queue stalls",
            "Bruno: The digest queue stalls every night around two.",
            "Bruno: First reply.",
            "Fabia: Seen it too.",
            "Fabia (this message shares the link): This write-up explains the lock. <https://example.com/locks>",
          ].join("\n\n"),
        );
        expect(rendered.prose).toBe(
          "This write-up explains the lock. The digest queue stalls every night around two.",
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "renders only the opening message when the post shares the link",
    () =>
      Effect.gen(function* () {
        yield* seedThread();

        const rendered = Option.getOrThrow(
          yield* renderContextTranscript({ hostKey: "post", postId: POST_ID }),
        );

        expect(rendered.transcript).toBe(
          "Title: Queue stalls\n\nBruno (this message shares the link): The digest queue stalls every night around two.",
        );
        expect(rendered.prose).toBe("The digest queue stalls every night around two.");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "returns none when the post or the host reply is missing",
    () =>
      Effect.gen(function* () {
        yield* seedThread();

        expect(
          yield* renderContextTranscript({ hostKey: "reply-missing", postId: POST_ID }),
        ).toEqual(Option.none());
        expect(yield* renderContextTranscript({ hostKey: "post", postId: "missing" })).toEqual(
          Option.none(),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

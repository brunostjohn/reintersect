import { describe, expect, it } from "@effect/vitest";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect } from "effect";
import { generateHeading } from "#notifications/postActivitySummary";
import { resolveReplyNotificationAuthors } from "#notifications/replyNotificationAuthors";

const TRANSFORMED_AT = new Date("2026-09-24T12:00:00.000Z");

describe("resolveReplyNotificationAuthors", () => {
  it.effect("deduplicates non-consecutive authors and orders them by reply count", () =>
    Effect.gen(function* () {
      expect(
        yield* resolveReplyNotificationAuthors([
          { firstName: "Ada", id: "member-1", image: "ada.png", imageTransformedAt: null },
          { firstName: "Grace", id: "member-2", image: null, imageTransformedAt: null },
          { firstName: "Ada", id: "member-1", image: "ada.png", imageTransformedAt: null },
          {
            firstName: "Linus",
            id: "member-3",
            image: "linus.png",
            imageTransformedAt: TRANSFORMED_AT,
          },
          { firstName: "Grace", id: "member-2", image: null, imageTransformedAt: null },
          { firstName: "Ada", id: "member-1", image: "ada.png", imageTransformedAt: null },
        ]),
      ).toEqual([
        {
          firstName: "Ada",
          avatar: "https://apollo.cdn.reintersect.com/ada.png",
          id: "member-1",
        },
        { firstName: "Grace", avatar: undefined, id: "member-2" },
        {
          firstName: "Linus",
          avatar: "https://apollo.cdn.reintersect.com/linus.png__v/w128.webp",
          id: "member-3",
        },
      ]);
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("uses the reply-count order for the digest heading", () =>
    Effect.gen(function* () {
      const authors = yield* resolveReplyNotificationAuthors([
        { firstName: "Grace", id: "member-2", image: null, imageTransformedAt: null },
        { firstName: "Ada", id: "member-1", image: "ada.png", imageTransformedAt: null },
        { firstName: "Ada", id: "member-1", image: "ada.png", imageTransformedAt: null },
        { firstName: "Linus", id: "member-3", image: "linus.png", imageTransformedAt: null },
        { firstName: "Ada", id: "member-1", image: "ada.png", imageTransformedAt: null },
        { firstName: "Linus", id: "member-3", image: "linus.png", imageTransformedAt: null },
      ]);

      expect(generateHeading(authors)).toBe("Ada, Linus, and Grace");
    }).pipe(Effect.provide(S3TestLayer)),
  );
});

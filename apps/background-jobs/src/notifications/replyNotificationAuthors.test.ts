import { describe, expect, it } from "@effect/vitest";
import { S3TestLayer } from "@reintersect/effect/test";
import { ActorAvatar } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { generateHeading } from "#notifications/postActivitySummary";
import { resolveReplyNotificationAuthors } from "#notifications/replyNotificationAuthors";

const TRANSFORMED_AT = new Date("2026-09-24T12:00:00.000Z");
const ada = {
  firstName: "Ada",
  id: "member-1",
  kind: "member",
  avatar: Option.some(ActorAvatar.StorageKey({ key: "ada.png" })),
  imageTransformedAt: null,
} as const;
const grace = {
  firstName: "Grace",
  id: "member-2",
  kind: "member",
  avatar: Option.none(),
  imageTransformedAt: null,
} as const;
const linus = {
  firstName: "Linus",
  id: "member-3",
  kind: "member",
  avatar: Option.some(ActorAvatar.StorageKey({ key: "linus.png" })),
  imageTransformedAt: TRANSFORMED_AT,
} as const;
const github = {
  firstName: "GitHub",
  id: "app-actor-1",
  kind: "app",
  avatar: Option.none(),
  imageTransformedAt: null,
} as const;
const reintersect = {
  firstName: "Reintersect",
  id: "reintersect",
  kind: "agent",
  avatar: Option.none(),
  imageTransformedAt: null,
} as const;
const aaron = {
  firstName: "Aaron Boodman",
  id: "external-actor-1",
  kind: "external",
  avatar: Option.some(ActorAvatar.Url({ url: "https://avatars.slack-edge.com/aaron.png" })),
  imageTransformedAt: null,
} as const;
const erik = {
  firstName: "Erik Arvidsson",
  id: "external-actor-2",
  kind: "external",
  avatar: Option.none(),
  imageTransformedAt: null,
} as const;

describe("resolveReplyNotificationAuthors", () => {
  it.effect("deduplicates non-consecutive authors and orders them by reply count", () =>
    Effect.gen(function* () {
      expect(yield* resolveReplyNotificationAuthors([ada, grace, ada, linus, grace, ada])).toEqual([
        {
          firstName: "Ada",
          avatar: "https://apollo.cdn.reintersect.com/ada.png",
          id: "member-1",
          kind: "member",
        },
        { firstName: "Grace", avatar: undefined, id: "member-2", kind: "member" },
        {
          firstName: "Linus",
          avatar: "https://apollo.cdn.reintersect.com/linus.png__v/w128.webp",
          id: "member-3",
          kind: "member",
        },
      ]);
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("keeps the app kind for an app author without an avatar", () =>
    Effect.gen(function* () {
      expect(yield* resolveReplyNotificationAuthors([github, ada])).toEqual([
        { firstName: "GitHub", avatar: undefined, id: "app-actor-1", kind: "app" },
        {
          firstName: "Ada",
          avatar: "https://apollo.cdn.reintersect.com/ada.png",
          id: "member-1",
          kind: "member",
        },
      ]);
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("keeps the agent kind and name for an agent author, with no image", () =>
    Effect.gen(function* () {
      expect(yield* resolveReplyNotificationAuthors([reintersect, ada])).toEqual([
        { firstName: "Reintersect", avatar: undefined, id: "reintersect", kind: "agent" },
        {
          firstName: "Ada",
          avatar: "https://apollo.cdn.reintersect.com/ada.png",
          id: "member-1",
          kind: "member",
        },
      ]);
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("uses the reply-count order for the digest heading", () =>
    Effect.gen(function* () {
      const authors = yield* resolveReplyNotificationAuthors([grace, ada, ada, linus, ada, linus]);

      expect(generateHeading(authors)).toBe("Ada, Linus, and Grace");
    }).pipe(Effect.provide(S3TestLayer)),
  );

  it.effect("keeps an external author's absolute avatar and full display name", () =>
    Effect.gen(function* () {
      const authors = yield* resolveReplyNotificationAuthors([aaron, erik, aaron]);

      expect(authors).toEqual([
        {
          firstName: "Aaron Boodman",
          avatar: "https://avatars.slack-edge.com/aaron.png",
          id: "external-actor-1",
          kind: "external",
        },
        {
          firstName: "Erik Arvidsson",
          avatar: undefined,
          id: "external-actor-2",
          kind: "external",
        },
      ]);
      expect(generateHeading(authors)).toBe("Aaron Boodman and Erik Arvidsson");
    }).pipe(Effect.provide(S3TestLayer)),
  );
});

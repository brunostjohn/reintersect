import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { AppStreamInvalidPayloadError } from "#appStreams/errors";
import { AppStreamEventBody } from "#appStreams/types";
import { decodeReintersectStreamEvent } from "./reintersect";

const DOCUMENT = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
};

describe("decodeReintersectStreamEvent", () => {
  it.effect("decodes a markdown body with no optional fields", () =>
    Effect.gen(function* () {
      const event = yield* decodeReintersectStreamEvent({ body: "Deployed **api**" });

      expect(event).toEqual({
        source: "reintersect",
        title: Option.none(),
        body: AppStreamEventBody.Markdown({ markdown: "Deployed **api**" }),
        threadKey: Option.none(),
        persona: { displayName: Option.none(), avatarUrl: Option.none() },
        idempotencyKey: Option.none(),
      });
    }),
  );

  it.effect("decodes a document body with every optional field", () =>
    Effect.gen(function* () {
      const event = yield* decodeReintersectStreamEvent({
        title: "Release 4.2",
        document: DOCUMENT,
        thread_key: "release:4.2",
        name: "Release bot",
        avatar_url: "https://example.com/bot.png",
        idempotency_key: "delivery-1",
      });

      expect(event).toEqual({
        source: "reintersect",
        title: Option.some("Release 4.2"),
        body: AppStreamEventBody.Document({ document: DOCUMENT }),
        threadKey: Option.some("release:4.2"),
        persona: {
          displayName: Option.some("Release bot"),
          avatarUrl: Option.some("https://example.com/bot.png"),
        },
        idempotencyKey: Option.some("delivery-1"),
      });
    }),
  );

  it.effect.each([
    ["both bodies", { body: "a", document: DOCUMENT }],
    ["no body", { title: "Only a title" }],
    ["unknown keys", { body: "a", text: "b" }],
    ["an http avatar", { body: "a", avatar_url: "http://example.com/a.png" }],
    ["a blank title", { body: "a", title: "  " }],
  ])("rejects %s as unrecognized", ([, payload]) =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(decodeReintersectStreamEvent(payload));

      expect(exit).toEqual(
        Exit.fail(new AppStreamInvalidPayloadError({ reason: "unrecognized-payload" })),
      );
    }),
  );
});

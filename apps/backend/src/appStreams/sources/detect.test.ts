import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import formEncodedFixture from "#appStreams/__fixtures__/slack/form-encoded.json";
import { AppStreamInvalidPayloadError } from "#appStreams/errors";
import { AppStreamEventBody } from "#appStreams/types";
import { decodeStreamEvent, parseStreamBody } from "./detect";

const bytesOf = (text: string) => new TextEncoder().encode(text);

const invalid = (reason: AppStreamInvalidPayloadError["reason"]) =>
  Exit.fail(new AppStreamInvalidPayloadError({ reason }));

describe("decodeStreamEvent", () => {
  it.effect("prefers the strict Reintersect payload", () =>
    Effect.gen(function* () {
      const event = yield* decodeStreamEvent({ body: "*not slack*", thread_key: "k" });

      expect(event.source).toBe("reintersect");
      expect(event.body).toEqual(AppStreamEventBody.Markdown({ markdown: "*not slack*" }));
    }),
  );

  it.effect("falls back to Slack when the strict decode fails", () =>
    Effect.gen(function* () {
      const event = yield* decodeStreamEvent({ text: "*bold*", channel: "#ops" });

      expect(event.source).toBe("slack");
      expect(event.body).toEqual(AppStreamEventBody.Markdown({ markdown: "**bold**" }));
    }),
  );

  it.effect("rejects payloads that match neither format", () =>
    Effect.gen(function* () {
      expect(yield* Effect.exit(decodeStreamEvent({ message: "hi" }))).toEqual(
        invalid("unrecognized-payload"),
      );
      expect(yield* Effect.exit(decodeStreamEvent([1, 2]))).toEqual(
        invalid("unrecognized-payload"),
      );
    }),
  );
});

describe("parseStreamBody", () => {
  it.effect("parses JSON with a charset parameter", () =>
    Effect.gen(function* () {
      const json = yield* parseStreamBody({
        contentType: "Application/JSON; charset=utf-8",
        bytes: bytesOf('{"body":"hi"}'),
      });

      expect(json).toEqual({ body: "hi" });
    }),
  );

  it.effect("parses the payload field of a form-encoded Slack body", () =>
    Effect.gen(function* () {
      const json = yield* parseStreamBody({
        contentType: formEncodedFixture.contentType,
        bytes: bytesOf(formEncodedFixture.body),
      });
      const event = yield* decodeStreamEvent(json);

      expect(event.source).toBe("slack");
      expect(event.body).toEqual(
        AppStreamEventBody.Markdown({
          markdown:
            "Backup ~~failed~~ succeeded for [nightly](https://backups.example.com/jobs/77)",
        }),
      );
    }),
  );

  it.effect("rejects invalid JSON, missing form payloads, and other content types", () =>
    Effect.gen(function* () {
      expect(
        yield* Effect.exit(
          parseStreamBody({ contentType: "application/json", bytes: bytesOf("{nope") }),
        ),
      ).toEqual(invalid("invalid-json"));
      expect(
        yield* Effect.exit(
          parseStreamBody({
            contentType: "application/x-www-form-urlencoded",
            bytes: bytesOf("payload=%7Bnope"),
          }),
        ),
      ).toEqual(invalid("invalid-json"));
      expect(
        yield* Effect.exit(
          parseStreamBody({
            contentType: "application/x-www-form-urlencoded",
            bytes: bytesOf("text=hi"),
          }),
        ),
      ).toEqual(invalid("unrecognized-payload"));
      expect(
        yield* Effect.exit(parseStreamBody({ contentType: "text/plain", bytes: bytesOf("hi") })),
      ).toEqual(invalid("unsupported-content-type"));
    }),
  );
});

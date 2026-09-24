import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import {
  createLinearEmoji,
  readLinearEmoji,
} from "#services/workspaceIntegrations/adapters/linear/emoji";
import {
  jsonResponse,
  type RecordedHttpRequest,
  recordingHttpClient,
} from "#testFixtures/httpClient";

const EMOJI = {
  id: "emoji-1",
  name: "reintersect",
  url: "https://uploads.linear.app/emoji/reintersect.png",
};

const OTHER_EMOJI = { id: "emoji-2", name: "shipit", url: "https://uploads.linear.app/shipit.png" };

describe("readLinearEmoji", () => {
  it.effect("finds the workspace emoji by name", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const emoji = yield* readLinearEmoji({
        accessToken: "lin_app_token",
        name: "reintersect",
      });

      expect(Option.getOrNull(emoji)).toStrictEqual(EMOJI);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.url).toBe("https://api.linear.app/graphql");
      expect(sent[0]?.body).toStrictEqual({ query: expect.stringContaining("emojis(first: 250)") });
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () => jsonResponse({ data: { emojis: { nodes: [OTHER_EMOJI, EMOJI] } } }),
        }),
      ),
    );
  });

  it.effect("answers none when the workspace has no emoji under that name", () =>
    Effect.gen(function* () {
      const emoji = yield* readLinearEmoji({ accessToken: "lin_app_token", name: "reintersect" });

      expect(Option.isNone(emoji)).toBe(true);
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () => jsonResponse({ data: { emojis: { nodes: [OTHER_EMOJI] } } }),
        }),
      ),
    ),
  );

  it.effect("fails with the GraphQL rejected cause when Linear answers 200 with errors", () =>
    Effect.gen(function* () {
      const { cause } = yield* Effect.flip(
        readLinearEmoji({ accessToken: "lin_app_token", name: "reintersect" }),
      );

      expect(cause._tag).toBe("IntegrationGraphqlRejectedCause");
      expect(cause).toMatchObject({ operation: "emojis", messages: ["Access denied"] });
      expect(JSON.stringify(cause)).not.toContain("lin_app_token");
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () => jsonResponse({ data: null, errors: [{ message: "Access denied" }] }),
        }),
      ),
    ),
  );
});

describe("createLinearEmoji", () => {
  it.effect("creates the emoji from the served asset url", () => {
    const sent: Array<RecordedHttpRequest> = [];

    return Effect.gen(function* () {
      const emoji = yield* createLinearEmoji({
        accessToken: "lin_app_token",
        name: "reintersect",
        url: "https://app.reintersect.com/brand/reintersect-emoji.png",
      });

      expect(emoji).toStrictEqual(EMOJI);
      expect(sent[0]?.body).toStrictEqual({
        query: expect.stringContaining("emojiCreate"),
        variables: {
          name: "reintersect",
          url: "https://app.reintersect.com/brand/reintersect-emoji.png",
        },
      });
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent,
          reply: () => jsonResponse({ data: { emojiCreate: { success: true, emoji: EMOJI } } }),
        }),
      ),
    );
  });

  it.effect("refuses an unsuccessful emojiCreate payload", () =>
    Effect.gen(function* () {
      const { cause } = yield* Effect.flip(
        createLinearEmoji({
          accessToken: "lin_app_token",
          name: "reintersect",
          url: "https://app.reintersect.com/brand/reintersect-emoji.png",
        }),
      );

      expect(cause._tag).toBe("IntegrationGraphqlRejectedCause");
      expect(cause).toMatchObject({
        operation: "emojiCreate",
        messages: ["An emoji with that name already exists"],
      });
    }).pipe(
      Effect.provide(
        recordingHttpClient({
          sent: [],
          reply: () =>
            jsonResponse({
              data: null,
              errors: [{ message: "An emoji with that name already exists" }],
            }),
        }),
      ),
    ),
  );
});

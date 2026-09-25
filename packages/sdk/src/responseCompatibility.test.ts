import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { vi } from "vitest";
import { ReintersectClient } from "./client";
import { createReintersectClient } from "./promiseClient";
import { Reintersect } from "./service";

const responseBody = {
  items: [
    {
      id: "conversation-id",
      circleId: "circle-id",
      title: { type: "doc", content: [{ type: "paragraph" }] },
      author: {
        id: "actor-id",
        kind: "app",
        displayName: "Deploy bot",
        avatarUrl: "https://example.com/bot.png",
        appStream: { id: "stream-id", name: "GitHub" },
        futureAuthorField: "ignored",
      },
      replyCount: 3,
      createdAt: "2026-07-17T12:00:00.000Z",
      updatedAt: "2026-07-17T13:00:00.000Z",
      futureItemField: "ignored",
    },
  ],
  nextCursor: null,
  futurePageField: "ignored",
};

const expectedPage = {
  items: [
    {
      id: "conversation-id",
      circleId: "circle-id",
      title: { type: "doc", content: [{ type: "paragraph" }] },
      author: {
        id: "actor-id",
        kind: "app",
        displayName: "Deploy bot",
        avatarUrl: "https://example.com/bot.png",
        appStream: { id: "stream-id", name: "GitHub" },
      },
      replyCount: 3,
      createdAt: new Date("2026-07-17T12:00:00.000Z"),
      updatedAt: new Date("2026-07-17T13:00:00.000Z"),
    },
  ],
  nextCursor: null,
};

const responseFetch = () =>
  vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(JSON.stringify(responseBody), {
        headers: { "content-type": "application/json" },
      }),
    ),
  );

describe("forward-compatible SDK responses", () => {
  it.effect("drops additive page, item, and nested fields in the Effect client", () => {
    const fetchImplementation = responseFetch();

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      const page = yield* reintersect.conversations.list({ slug: "general" });

      expect(page).toEqual(expectedPage);
    }).pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: "rei_test",
          baseUrl: "https://example.com",
          fetch: fetchImplementation,
        }),
      ),
    );
  });

  it("drops additive page, item, and nested fields in the async client", async () => {
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: responseFetch(),
    });

    const result = await client.conversations.list({ slug: "general" });
    await client.close();

    expect(result).toEqual({ data: expectedPage, error: null });
  });
});

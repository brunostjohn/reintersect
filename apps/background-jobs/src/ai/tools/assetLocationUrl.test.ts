import type { AccessibleAsset } from "#assets/accessibleAsset";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { assetLocationUrl } from "./assetLocationUrl";

const commentAsset = { uploadLocation: "Comment", locationId: "message-1" } as AccessibleAsset;

const urlFor = (message: unknown) =>
  assetLocationUrl(commentAsset).pipe(
    Effect.provideService(PrismaService, {
      teamMessageBoardPostComment: { findUnique: () => Effect.succeed(message) },
    } as never),
  );

const POST = { id: "post-1", team: { slug: "launch" } };

describe("assetLocationUrl", () => {
  it.effect("links a file on an unfiled chat message to that message in the circle chat", () =>
    Effect.gen(function* () {
      const url = yield* urlFor({
        id: "message-1",
        postId: null,
        repliesToId: null,
        streamEntry: { id: "entry-1" },
        team: { slug: "launch" },
        post: null,
      });

      expect(url).toBe(`${appUrl}/circles/launch#chat-message-1`);
    }),
  );

  it.effect("links a file on a filed chat message into the chat as well", () =>
    Effect.gen(function* () {
      const url = yield* urlFor({
        id: "message-1",
        postId: POST.id,
        repliesToId: null,
        streamEntry: { id: "entry-1" },
        team: { slug: "launch" },
        post: POST,
      });

      expect(url).toBe(`${appUrl}/circles/launch#chat-message-1`);
    }),
  );

  it.effect("keeps the reply link for a board reply", () =>
    Effect.gen(function* () {
      const url = yield* urlFor({
        id: "message-1",
        postId: POST.id,
        repliesToId: "parent-1",
        streamEntry: null,
        team: null,
        post: POST,
      });

      expect(url).toBe(
        `${appUrl}/circles/launch/conversation/post-1#reply-parent-1-subreply-message-1`,
      );
    }),
  );

  it.effect("falls back to the app when the message is gone", () =>
    Effect.gen(function* () {
      expect(yield* urlFor(null)).toBe(appUrl);
    }),
  );
});

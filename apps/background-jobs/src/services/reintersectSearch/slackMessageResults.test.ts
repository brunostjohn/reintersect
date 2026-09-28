import type { IndexedSearchHit } from "./results";
import { describe, expect, it } from "@effect/vitest";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, HashMap, Option } from "effect";
import { vi } from "vitest";
import { makeSlackMessageResultHydrator } from "./slackMessageResults";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const circle = { description: null, emoji: "🛠️", id: "circle-1", name: "Eng", slug: "eng" };

const slackHit = (id: string): IndexedSearchHit => ({
  id,
  _federation: { indexUid: "slackMessages", queriesPosition: 0, weightedRankingScore: 0.8 },
  _formatted: { text: "Deploy is stuck on the migration" },
});

const row = (id: string, postId: string | null) => ({
  id,
  teamId: "circle-1",
  slackChannelName: "eng",
  kind: postId ? "threadParent" : "message",
  plainText: "Deploy is stuck on the migration step",
  replyCount: postId ? 2 : 0,
  postId,
  createdAt: new Date("2026-08-01T10:00:00.000Z"),
  author: { displayName: "", realName: "Kai Moreno" },
});

describe("makeSlackMessageResultHydrator", () => {
  it.effect("scopes rows to the caller's circles and links the archive or the conversation", () => {
    const findMany = vi.fn(() => Effect.succeed([row("sam_1", null), row("sam_2", "post-9")]));
    const hydrate = makeSlackMessageResultHydrator({
      slackArchiveMessage: { findMany },
    } as never);

    return Effect.gen(function* () {
      const results = yield* hydrate({
        circles: [circle],
        hits: [slackHit("sam_1"), slackHit("sam_2")],
        subject: SUBJECT,
      });

      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: { in: ["sam_1", "sam_2"] },
            organizationId: "org-1",
            teamId: { in: ["circle-1"] },
          },
        }),
      );
      expect(Option.getOrThrow(HashMap.get(results, "sam_1"))).toEqual({
        kind: "slackMessage",
        authorName: "Kai Moreno",
        channelName: "eng",
        circle: { emoji: "🛠️", id: "circle-1", name: "Eng", slug: "eng" },
        createdAt: new Date("2026-08-01T10:00:00.000Z"),
        excerpt: "Deploy is stuck on the migration",
        id: "sam_1",
        messageKind: "message",
        replyCount: 0,
        url: new URL("/circles/eng/slack#message-sam_1", appUrl).toString(),
      });
      expect(Option.getOrThrow(HashMap.get(results, "sam_2"))).toMatchObject({
        conversationId: "post-9",
        url: new URL("/circles/eng/conversation/post-9", appUrl).toString(),
      });
    });
  });

  it.effect("skips the database when no Slack message matched", () => {
    const findMany = vi.fn();
    const hydrate = makeSlackMessageResultHydrator({
      slackArchiveMessage: { findMany },
    } as never);

    return Effect.gen(function* () {
      const results = yield* hydrate({ circles: [circle], hits: [], subject: SUBJECT });

      expect(HashMap.size(results)).toBe(0);
      expect(findMany).not.toHaveBeenCalled();
    });
  });
});

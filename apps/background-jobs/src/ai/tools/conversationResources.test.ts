import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { Audience, ToolAudience } from "./audience";
import { conversationResources } from "./conversationResources";

const POST_RESOURCES = [
  {
    boundBy: "post",
    externalRef: "linear:issue:REI-42",
    provider: "Linear",
    reason: null,
    resource: {
      authorLogin: null,
      authorName: "Fabia Costa",
      description: "Onboarding drops members on step three.",
      details: { _tag: "linear", kind: "issue", stateType: "started" },
      goneAt: null,
      state: "In Progress",
      title: "REI-42 Onboarding drop-off",
      url: "https://linear.app/reintersect/issue/REI-42",
    },
  },
  {
    boundBy: "post",
    externalRef: "granola:note:note-1",
    provider: "Granola",
    reason: null,
    resource: {
      authorLogin: null,
      authorName: null,
      description: "## Rollout\n\n- Mobile drafts land first\n  - Desktop follows next week",
      details: { _tag: "granola", folderIds: [] },
      goneAt: new Date("2026-09-10T00:00:00.000Z"),
      state: null,
      title: "Launch retro",
      url: "https://notes.granola.ai/note-1",
    },
  },
];

const resourcesLayer = () => {
  const findResources = vi.fn(() => Effect.succeed(POST_RESOURCES));
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(PrismaService, {
      postResource: { findMany: findResources },
      postLink: { findMany: () => Effect.succeed([]) },
    } as never),
  );

  return { findResources, layer };
};

describe("conversation resources", () => {
  it.effect("retains provider status, gone markers and normalized descriptions", () => {
    const { layer } = resourcesLayer();

    return conversationResources("post-1").pipe(
      Effect.tap((resources) =>
        Effect.sync(() => {
          expect(resources).toEqual([
            expect.objectContaining({
              kind: "issue",
              provider: "Linear",
              title: "REI-42 Onboarding drop-off",
              status: "In Progress",
              gone: false,
              relationship: "linked",
            }),
            expect.objectContaining({
              kind: "note",
              provider: "Granola",
              gone: true,
              description: "## Rollout - Mobile drafts land first - Desktop follows next week",
            }),
          ]);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("does not query caller-private resources for circle or pair audiences", () => {
    const { findResources, layer } = resourcesLayer();

    return Effect.gen(function* () {
      const audiences = [
        Audience.Circle({
          circleId: "circle-1",
          allowedCircleIds: ["circle-1"],
          sourcePostId: "post-1",
          sourceReplyId: Option.none(),
        }),
        Audience.Pair({
          memberIds: ["member-1", "member-2"],
          allowedCircleIds: ["circle-1"],
          sourceMessageId: "message-1",
        }),
      ];
      for (const audience of audiences) {
        expect(
          yield* conversationResources("post-1").pipe(
            Effect.provideService(ToolAudience, audience),
          ),
        ).toEqual([]);
      }
      expect(findResources).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});

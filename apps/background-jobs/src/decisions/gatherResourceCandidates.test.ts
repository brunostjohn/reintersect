import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { projectDocumentSegments } from "@reintersect/tiptap/isomorphic/projection";
import { Effect } from "effect";
import { vi } from "vitest";
import { loadDecisionResourceCandidates } from "./gatherResourceCandidates";

const APP_ORIGIN = vi.hoisted(() => "https://dashboard.decisions.reintersect.local:1355");

vi.mock("@reintersect/effect/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/effect/utils")>()),
  appUrl: APP_ORIGIN,
}));

const candidates = (
  projectedSegments: Parameters<typeof loadDecisionResourceCandidates>[0]["projectedSegments"],
) =>
  loadDecisionResourceCandidates({
    organizationId: "org-1",
    postId: "post-1",
    projectedSegments,
  }).pipe(
    Effect.provideService(PrismaService, {
      postResource: { findMany: () => Effect.succeed([]) },
      connectorResource: { findMany: () => Effect.succeed([]) },
    } as never),
  );

const chip = (url: string) =>
  projectDocumentSegments({
    type: "doc",
    content: [
      { type: "externalReference", attrs: { provider: "web", identifier: url, url, title: null } },
    ],
  });

describe("loadDecisionResourceCandidates", () => {
  it.effect("excludes configured app URLs from external decision resources", () =>
    Effect.gen(function* () {
      const result = yield* candidates([
        {
          type: "text",
          text: "Conversation",
          href: `${APP_ORIGIN}/circles/team/conversation/post-2`,
        },
        { type: "text", text: "Settings", href: `${APP_ORIGIN}/settings/profile` },
        ...chip(`${APP_ORIGIN}/circles/team/conversation/post-3`),
        { type: "text", text: "Evidence", href: "https://example.com/evidence" },
      ]);

      expect(result.candidates.map(({ candidate }) => candidate.link.externalRef)).toEqual([
        "web:https://example.com/evidence",
      ]);
    }),
  );

  it.effect("keeps explicitly included media while excluding plain media links", () =>
    Effect.gen(function* () {
      const result = yield* candidates([
        { type: "text", text: "Image", href: "https://example.com/plain.png" },
        ...chip("https://example.com/included.png"),
      ]);

      expect(result.candidates.map(({ candidate }) => candidate.link.externalRef)).toEqual([
        "web:https://example.com/included.png",
      ]);
    }),
  );
});

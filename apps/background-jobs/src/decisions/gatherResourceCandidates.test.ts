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

type ProjectedSegments = Parameters<typeof loadDecisionResourceCandidates>[0]["projectedSegments"];

const boundResource = (externalRef: string, url: string) => ({
  externalRef,
  provider: "Web",
  boundBy: "post",
  dismissedAt: null,
  resource: {
    externalRef,
    provider: "Web",
    url,
    title: null,
    state: null,
    syncedAt: null,
    goneAt: null,
  },
});

interface CandidatesOptions {
  readonly connectedCircle?: boolean;
  readonly bound?: ReadonlyArray<ReturnType<typeof boundResource>>;
}

const candidates = (
  projectedSegments: ProjectedSegments,
  { connectedCircle = false, bound = [] }: CandidatesOptions = {},
) =>
  loadDecisionResourceCandidates({
    connectedCircle,
    organizationId: "org-1",
    postId: "post-1",
    projectedSegments,
  }).pipe(
    Effect.provideService(PrismaService, {
      postResource: { findMany: () => Effect.succeed(bound) },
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

  it.effect("never offers an app reference chip as a web resource", () =>
    Effect.gen(function* () {
      const result = yield* candidates([
        ...projectDocumentSegments({
          type: "doc",
          content: [
            {
              type: "externalReference",
              attrs: {
                provider: "integration",
                identifier: "app_deploys:deployment:dpl_1",
                url: "https://example.com/deploys/dpl_1",
                title: "Deploy dpl_1",
              },
            },
          ],
        }),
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

  it.effect("reads only links in the gathered messages in a connected circle", () =>
    Effect.gen(function* () {
      const bound = [
        boundResource("web:https://example.com/internal-only", "https://example.com/internal-only"),
      ];
      const segments = chip("https://example.com/shared");
      const refs = (
        result: Effect.Effect.Success<ReturnType<typeof loadDecisionResourceCandidates>>,
      ) => result.candidates.map(({ candidate }) => candidate.link.externalRef);

      const connected = yield* candidates(segments, { connectedCircle: true, bound });
      const open = yield* candidates(segments, { bound });

      expect(refs(connected)).toEqual(["web:https://example.com/shared"]);
      expect(refs(open)).toEqual([
        "web:https://example.com/shared",
        "web:https://example.com/internal-only",
      ]);
    }),
  );
});

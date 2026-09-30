import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { resolvePublicRecapLinkPostIds } from "#calls/publicRecapLinks";

const SHARED = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const UNKNOWN = "Zz1MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

const SHARE_ORIGIN = "http://localhost:5178";

interface FakeCall {
  readonly id: string;
  readonly postId: string;
  readonly recapShareToken: string;
}

const CALLS: ReadonlyArray<FakeCall> = [
  { id: "call_1", postId: "post_1", recapShareToken: SHARED },
];

interface Asked {
  readonly findMany: Array<unknown>;
}

const prismaFor = (asked: Asked) =>
  Layer.succeed(PrismaService, {
    callInvite: { findUnique: () => Effect.succeed(null) },
    call: {
      findUnique: ({ where }: { readonly where: { readonly recapShareToken: string } }) =>
        Effect.succeed(
          CALLS.find(({ recapShareToken }) => recapShareToken === where.recapShareToken)
            ? {
                id: "call_1",
                status: "ended",
                processingStatus: "ready",
                summary: { headline: "Pricing" },
                recapSharedById: "mem_1",
              }
            : null,
        ),
      findMany: (args: unknown) =>
        Effect.sync(() => {
          asked.findMany.push(args);

          return [{ postId: "post_1" }];
        }),
    },
  } as never);

describe("resolvePublicRecapLinkPostIds", () => {
  it.effect("reads the conversation behind each share link it can verify, in the workspace", () =>
    Effect.gen(function* () {
      const asked: Asked = { findMany: [] };
      const postIds = yield* resolvePublicRecapLinkPostIds({
        links: [
          `https://shared.reintersect.com/call/${SHARED}`,
          `${SHARE_ORIGIN}/call/${SHARED}`,
          `https://shared.reintersect.com/call/${UNKNOWN}`,
          "https://app.reintersect.com/circles/eng/conversation/post_9",
        ],
        shareOrigin: SHARE_ORIGIN,
        organizationId: "org_1",
      }).pipe(Effect.provide(prismaFor(asked)));

      expect(postIds).toStrictEqual(["post_1"]);
      expect(asked.findMany).toStrictEqual([
        { where: { id: { in: ["call_1"] }, organizationId: "org_1" }, select: { postId: true } },
      ]);
    }),
  );

  it.effect("asks nothing when no share link verifies", () =>
    Effect.gen(function* () {
      const asked: Asked = { findMany: [] };
      const postIds = yield* resolvePublicRecapLinkPostIds({
        links: [`https://shared.reintersect.com/call/${UNKNOWN}`, "https://example.test"],
        shareOrigin: SHARE_ORIGIN,
      }).pipe(Effect.provide(prismaFor(asked)));

      expect(postIds).toStrictEqual([]);
      expect(asked.findMany).toStrictEqual([]);
    }),
  );
});

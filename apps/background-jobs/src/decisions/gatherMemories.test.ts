import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services";
import { projectDocumentSegments } from "@reintersect/tiptap/isomorphic/projection";
import { Effect, Layer } from "effect";
import { afterEach, vi } from "vitest";
import { gatherRelatedMemories } from "#decisions/gatherMemories";

const extras = vi.hoisted(() => ({ enabled: true }));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectModule.void,
    memoryExtrasEnabled: () => EffectModule.succeed(extras.enabled),
  };
});

afterEach(() => {
  extras.enabled = true;
});

const ORGANIZATION_ID = "organization-1";
const RESOLVER_MEMBER_ID = "member-resolver";
const MENTIONED_MEMBER_ID = "member-mentioned";
const TEAM_ID = "circle-1";

const FACT_TEXT = "F".repeat(500);

const projectedSegments = projectDocumentSegments({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Does " },
        {
          type: "mention",
          attrs: { id: MENTIONED_MEMBER_ID, itemType: "person", text: "Fabia Moretti" },
        },
        { type: "text", text: " still own the indexer?" },
      ],
    },
  ],
});

const entityPage = (entity: string, facts: number) => ({
  entity,
  aliases: [],
  facts: Array.from({ length: facts }, (_, index) => ({
    id: `memory-${entity}-${index}`,
    text: FACT_TEXT,
    kind: "knowledge" as const,
    salience: "useful" as const,
    scope: { kind: "workspace" as const, organizationId: ORGANIZATION_ID },
    aboutMemberId: null,
    createdAt: new Date("2026-09-10T09:00:00.000Z"),
    dueAt: null,
    decisionId: null,
  })),
  relations: [],
  decisions: [],
  commitments: [],
  lastSeenAt: new Date("2026-09-10T09:00:00.000Z"),
});

const stubLayer = (page: ReturnType<typeof vi.fn>) =>
  Layer.mergeAll(
    Layer.succeed(AgentMemory, { entities: { page } } as never),
    Layer.succeed(PosthogService, {} as never),
    Layer.succeed(PrismaService, {
      member: {
        findMany: () =>
          Effect.succeed([
            { id: RESOLVER_MEMBER_ID, userId: "user-resolver", user: { name: "Bruno St John" } },
            { id: MENTIONED_MEMBER_ID, userId: "user-fabia", user: { name: "Fabia Moretti" } },
          ]),
      },
      team: { findFirst: () => Effect.succeed({ name: "All Hands" }) },
    } as never),
  );

const gather = gatherRelatedMemories({
  organizationId: ORGANIZATION_ID,
  projectedSegments,
  requestedBy: RESOLVER_MEMBER_ID,
  teamId: TEAM_ID,
});

describe("gatherRelatedMemories", () => {
  it.effect("reads a page for every mentioned person and for the circle", () =>
    Effect.gen(function* () {
      const page = vi.fn((options: { readonly entity: string }) =>
        Effect.succeed(entityPage(options.entity, 1)),
      );

      const segments = yield* gather.pipe(Effect.provide(stubLayer(page)));

      expect(page.mock.calls.map(([options]) => options)).toStrictEqual([
        {
          entity: "Fabia Moretti",
          limit: 3,
          scopes: [
            { kind: "circle", organizationId: ORGANIZATION_ID, teamId: TEAM_ID },
            { kind: "workspace", organizationId: ORGANIZATION_ID },
          ],
          subject: {
            memberId: RESOLVER_MEMBER_ID,
            orgId: ORGANIZATION_ID,
            userId: "user-resolver",
          },
        },
        expect.objectContaining({ entity: "All Hands" }),
      ]);
      expect(segments).toHaveLength(1);
      expect(segments[0]).toMatchObject({ type: "text" });
    }),
  );

  it.effect("stops adding lines once the background reaches its cap", () =>
    Effect.gen(function* () {
      const page = vi.fn((options: { readonly entity: string }) =>
        Effect.succeed(entityPage(options.entity, 3)),
      );

      const segments = yield* gather.pipe(Effect.provide(stubLayer(page)));
      const [segment] = segments;
      const text = segment?.type === "text" ? segment.text : "";

      expect(text.startsWith("Background from memory:\n")).toBe(true);
      expect(text.trimEnd().length).toBeLessThanOrEqual(1200);
      expect(text.split("\n- ")).toHaveLength(3);
    }),
  );

  it.effect("never fails the gather when the memory read breaks", () =>
    Effect.gen(function* () {
      const page = vi.fn(() => Effect.die(new Error("Postgres is unreachable")));

      const segments = yield* gather.pipe(Effect.provide(stubLayer(page)));

      expect(segments).toStrictEqual([]);
    }),
  );

  it.effect("hands back nothing while the memory extras are off", () => {
    extras.enabled = false;
    const page = vi.fn(() => Effect.succeed(entityPage("Fabia Moretti", 1)));

    return Effect.gen(function* () {
      const segments = yield* gather.pipe(Effect.provide(stubLayer(page)));

      expect(segments).toStrictEqual([]);
      expect(page).not.toHaveBeenCalled();
    });
  });
});

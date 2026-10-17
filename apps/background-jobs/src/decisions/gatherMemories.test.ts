import type { MemoryScope, RetrieveOptions } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { externalReferenceText } from "@reintersect/tiptap/isomorphic";
import { projectDocumentSegments } from "@reintersect/tiptap/isomorphic/projection";
import { Cause, Effect, Exit, Fiber, Layer, Option, TestClock } from "effect";
import { afterEach, vi } from "vitest";
import {
  type GatherRelatedMemoriesOptions,
  gatherRelatedMemories,
} from "#decisions/gatherMemories";

const flags = vi.hoisted(() => ({ memory: true, extras: true, memoryStalls: false }));

vi.mock("#memory/flag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryOff: () => EffectModule.void,
    memoryEnabled: () =>
      flags.memoryStalls ? EffectModule.never : EffectModule.sync(() => flags.memory),
  };
});

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectModule.void,
    memoryExtrasEnabled: () => EffectModule.sync(() => flags.extras),
  };
});

const publicCircles = vi.hoisted(() => ({
  scopes: [] as ReadonlyArray<{ kind: "circle"; organizationId: string; teamId: string }>,
  requests: [] as Array<{ readonly circleId: string; readonly connected: boolean }>,
}));

vi.mock("#memory/publicCircleScopes", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    publicCircleMemoryScopes: (options: {
      readonly circleId: string;
      readonly connected: boolean;
    }) =>
      EffectModule.sync(() => {
        publicCircles.requests.push(options);

        return options.connected ? [] : publicCircles.scopes;
      }),
  };
});

afterEach(() => {
  flags.memory = true;
  flags.extras = true;
  flags.memoryStalls = false;
  publicCircles.scopes = [];
  publicCircles.requests = [];
});

const ORGANIZATION_ID = "organization-1";

const REQUESTED_BY = "member-resolver";

const REQUESTED_USER_ID = "user-resolver";

const TEAM_ID = "circle-1";

const POST_ID = "post-current";

const REFERENCE_TIME = "2026-09-30T10:00:00.000Z";

const SUBJECT = { memberId: REQUESTED_BY, orgId: ORGANIZATION_ID, userId: REQUESTED_USER_ID };

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: ORGANIZATION_ID,
  teamId: TEAM_ID,
};

const SCOPES: ReadonlyArray<MemoryScope> = [
  CIRCLE_SCOPE,
  { kind: "workspace", organizationId: ORGANIZATION_ID },
];

const DESIGN_TEAM_ID = "circle-design";

const DESIGN_SCOPE = {
  kind: "circle" as const,
  organizationId: ORGANIZATION_ID,
  teamId: DESIGN_TEAM_ID,
};

const LINEAR_REFERENCE = {
  provider: "linear" as const,
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123/fix#comment-1",
  title: "Indexer handoff",
};

const TITLE_SEGMENTS = projectDocumentSegments({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "  Indexer  " },
        {
          type: "mention",
          attrs: { id: "member-fabia", itemType: "person", text: "Fabia Moretti" },
        },
        { type: "text", text: " tracks " },
        { type: "externalReference", attrs: LINEAR_REFERENCE },
        { type: "text", text: ` ${"t".repeat(230)}` },
      ],
    },
  ],
});

const BODY_SEGMENTS = projectDocumentSegments({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: `Body  ${"b".repeat(700)}` }] }],
});

const CLOSEOUT_SEGMENTS = projectDocumentSegments({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Resolution followed " },
        {
          type: "mention",
          attrs: { id: "member-bruno", itemType: "person", text: "Bruno St John" },
        },
        { type: "text", text: ` ${"c".repeat(500)}` },
      ],
    },
  ],
});

const OPTIONS: GatherRelatedMemoriesOptions = {
  connectedCircle: false,
  organizationId: ORGANIZATION_ID,
  postId: POST_ID,
  requestedBy: REQUESTED_BY,
  teamId: TEAM_ID,
  referenceTime: REFERENCE_TIME,
  title: TITLE_SEGMENTS,
  body: BODY_SEGMENTS,
  closeout: CLOSEOUT_SEGMENTS,
};

interface MemoryHit {
  readonly id: string;
}

interface MemoryRow {
  readonly id: string;
  readonly kind: string;
  readonly text: string;
  readonly scopeKey?: string;
  readonly provenance: ReadonlyArray<{
    readonly observedAt: Date;
    readonly sourceKind: string;
  }>;
}

interface MemoryQuery {
  readonly where: unknown;
  readonly select: unknown;
}

interface HarnessOptions {
  readonly hits?: ReadonlyArray<MemoryHit>;
  readonly rows?: ReadonlyArray<MemoryRow>;
  readonly retrieve?: (
    options: RetrieveOptions,
  ) => Effect.Effect<ReadonlyArray<MemoryHit>, unknown>;
  readonly findMany?: (query: MemoryQuery) => Effect.Effect<ReadonlyArray<MemoryRow>, unknown>;
  readonly member?: { readonly id: string; readonly userId: string } | null;
}

const memoryRow = ({
  id,
  kind = "knowledge",
  observedAt = "2026-09-25T12:00:00.000Z",
  scopeKey: key = scopeKey(CIRCLE_SCOPE),
  sourceKind = "post",
  text = `Authoritative ${id}`,
}: {
  readonly id: string;
  readonly kind?: string;
  readonly observedAt?: string;
  readonly scopeKey?: string;
  readonly sourceKind?: string;
  readonly text?: string;
}): MemoryRow => ({
  id,
  kind,
  text,
  scopeKey: key,
  provenance: [{ observedAt: new Date(observedAt), sourceKind }],
});

const SCOPED_ROWS = [
  memoryRow({ id: "memory-circle", text: "circle fact" }),
  memoryRow({ id: "memory-workspace", text: "workspace fact" }),
];

const scopedRetrieve = ({ scopes }: RetrieveOptions) =>
  Effect.succeed(scopes.map((scope) => ({ id: `memory-${scope.kind}` })));

const makeHarness = ({
  hits = [{ id: "memory-1" }],
  rows = [memoryRow({ id: "memory-1" })],
  retrieve = () => Effect.succeed(hits),
  findMany = () => Effect.succeed(rows),
  member = { id: REQUESTED_BY, userId: REQUESTED_USER_ID },
}: HarnessOptions = {}) => {
  const retrieveMemory = vi.fn(retrieve);
  const findMember = vi.fn(() => Effect.succeed(member));
  const findMemories = vi.fn(findMany);
  const layer = Layer.mergeAll(
    Layer.succeed(AgentMemory, { retrieve: retrieveMemory } as never),
    Layer.succeed(PosthogService, {} as never),
    Layer.succeed(PrismaService, {
      member: { findFirst: findMember },
      agentMemory: { findMany: findMemories },
    } as never),
  );

  return { findMember, findMemories, layer, retrieveMemory };
};

const gather = (
  layer: Layer.Layer<AgentMemory | PrismaService | PosthogService>,
  connectedCircle = false,
) => gatherRelatedMemories({ ...OPTIONS, connectedCircle }).pipe(Effect.provide(layer));

describe("gatherRelatedMemories", () => {
  it.effect("queries title, body, and closeout labels with bounded projected text", () =>
    Effect.gen(function* () {
      const harness = makeHarness();

      yield* gather(harness.layer);

      const query = harness.retrieveMemory.mock.calls[0]?.[0];
      const queryTitle =
        `Indexer Fabia Moretti tracks ${externalReferenceText(LINEAR_REFERENCE)} ${"t".repeat(230)}`
          .slice(0, 200)
          .trimEnd();
      const queryBody = `Body ${"b".repeat(700)}`.slice(0, 600).trimEnd();
      const queryCloseout = `Resolution followed Bruno St John ${"c".repeat(500)}`
        .slice(0, 400)
        .trimEnd();

      expect(query?.query).toBe(
        `Title: ${queryTitle}\nBody: ${queryBody}\nCloseout: ${queryCloseout}`,
      );
      expect(query).toMatchObject({
        entityIndex: false,
        hops: 0,
        limit: 32,
        scopes: SCOPES,
        subject: SUBJECT,
      });
      expect(harness.findMember).toHaveBeenCalledWith({
        where: { id: REQUESTED_BY, organizationId: ORGANIZATION_ID },
        select: { id: true, userId: true },
      });
    }),
  );

  it.effect("drops absent rows, caps context facts, and preserves search rank", () =>
    Effect.gen(function* () {
      const absentIds = Array.from({ length: 8 }, (_, index) => `absent-${index + 1}`);
      const eligibleIds = Array.from({ length: 10 }, (_, index) => `eligible-${index + 1}`);
      const hits = [...absentIds, ...eligibleIds].map((id) => ({ id }));
      const harness = makeHarness({
        hits,
        rows: eligibleIds
          .slice()
          .reverse()
          .map((id) => memoryRow({ id })),
      });

      const context = yield* gather(harness.layer);
      const query = harness.findMemories.mock.calls[0]?.[0];
      const eligibleProvenance = {
        conversationId: null,
        observedAt: { lte: new Date(REFERENCE_TIME) },
        AND: [
          { OR: [{ postId: null }, { post: { teamId: { in: [TEAM_ID] } } }] },
          { OR: [{ callId: null }, { call: { teamId: { in: [TEAM_ID] } } }] },
        ],
      };

      expect(harness.retrieveMemory).toHaveBeenCalledWith({
        entityIndex: false,
        hops: 0,
        limit: 32,
        query: expect.any(String),
        scopes: SCOPES,
        subject: SUBJECT,
      });
      expect(query).toMatchObject({
        where: {
          id: { in: hits.map(({ id }) => id) },
          ...AGENT_MEMORY_CURRENT_WHERE,
          ...agentMemoryAccessibleBy(SUBJECT),
          scopeKey: { in: SCOPES.map(scopeKey) },
          AND: [
            { OR: [{ validUntil: null }, { validUntil: { gt: expect.any(Date) } }] },
            { provenance: { none: { postId: POST_ID } } },
            { provenance: { some: eligibleProvenance } },
          ],
        },
        select: {
          id: true,
          kind: true,
          text: true,
          provenance: {
            where: eligibleProvenance,
            orderBy: [{ observedAt: "desc" }, { sourceKind: "asc" }, { id: "asc" }],
            take: 1,
            select: { observedAt: true, sourceKind: true },
          },
        },
      });
      const contextLines = Option.getOrThrow(context).split("\n");
      const renderedIds = contextLines.slice(1).map((line) => line.match(/id=([^;]+)/u)?.[1]);

      expect(renderedIds).toEqual(eligibleIds.slice(0, 8));
      expect(contextLines).toHaveLength(9);
    }),
  );

  it.effect("keeps metadata and whole facts within the 1200-character context budget", () =>
    Effect.gen(function* () {
      const longText = "L".repeat(1000);
      const shortText = "A later concise fact remains complete.";
      const harness = makeHarness({
        hits: [{ id: "long" }, { id: "short" }],
        rows: [
          memoryRow({ id: "long", text: longText }),
          memoryRow({ id: "short", text: shortText }),
        ],
      });

      const context = Option.getOrThrow(yield* gather(harness.layer));

      expect(context.length).toBeLessThanOrEqual(1200);
      expect(context).toContain(longText);
      expect(context).not.toContain(shortText);
      expect(context).toContain(
        "kind=knowledge; observedAt=2026-09-25T12:00:00.000Z; sourceKind=post",
      );
      expect(context).not.toContain("id=short");

      const oversized = makeHarness({
        hits: [{ id: "oversized" }, { id: "short" }],
        rows: [
          memoryRow({ id: "oversized", text: "X".repeat(1200) }),
          memoryRow({ id: "short", text: shortText }),
        ],
      });
      const laterContext = Option.getOrThrow(yield* gather(oversized.layer));

      expect(laterContext).not.toContain("X".repeat(1200));
      expect(laterContext).toContain(shortText);
    }),
  );

  it.effect("returns nothing when resolver identity or retrieved candidates are absent", () =>
    Effect.gen(function* () {
      const missingResolver = makeHarness({ member: null });
      const emptyRetrieval = makeHarness({ hits: [], rows: [] });

      expect(yield* gather(missingResolver.layer)).toEqual(Option.none());
      expect(missingResolver.retrieveMemory).not.toHaveBeenCalled();
      expect(yield* gather(emptyRetrieval.layer)).toEqual(Option.none());
      expect(emptyRetrieval.findMemories).not.toHaveBeenCalled();
    }),
  );

  it.effect("reads only the circle's own memory for a connected circle", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ retrieve: scopedRetrieve, rows: SCOPED_ROWS });

      const context = Option.getOrThrow(yield* gather(harness.layer, true));

      expect(harness.retrieveMemory.mock.calls[0]?.[0]?.scopes).toStrictEqual([CIRCLE_SCOPE]);
      expect(harness.findMemories.mock.calls[0]?.[0]).toMatchObject({
        where: { scopeKey: { in: [scopeKey(CIRCLE_SCOPE)] } },
      });
      expect(context).toContain("circle fact");
      expect(context).not.toContain("workspace fact");
    }),
  );

  it.effect("never backs a connected decision with memory only a connector sync supports", () =>
    Effect.gen(function* () {
      const harness = makeHarness();

      yield* gather(harness.layer, true);

      const crossable = { sourceKind: { not: "connector" } };

      expect(harness.findMemories.mock.calls[0]?.[0]).toMatchObject({
        where: { AND: [{}, {}, { provenance: { some: crossable } }] },
        select: { provenance: { where: crossable } },
      });

      const open = makeHarness();

      yield* gather(open.layer);

      expect(JSON.stringify(open.findMemories.mock.calls[0]?.[0]?.where)).not.toContain(
        "connector",
      );
    }),
  );

  it.effect("reads the workspace's other public circles and the sources they hold", () =>
    Effect.gen(function* () {
      publicCircles.scopes = [DESIGN_SCOPE];

      const harness = makeHarness({
        retrieve: ({ scopes }) =>
          Effect.succeed(
            scopes.some((scope) => scopeKey(scope) === scopeKey(DESIGN_SCOPE))
              ? [{ id: "memory-design" }]
              : [{ id: "memory-circle" }],
          ),
        rows: [
          memoryRow({ id: "memory-circle", text: "circle fact" }),
          memoryRow({
            id: "memory-design",
            scopeKey: scopeKey(DESIGN_SCOPE),
            text: "design fact",
          }),
        ],
      });

      const context = Option.getOrThrow(yield* gather(harness.layer));
      const query = harness.findMemories.mock.calls[0]?.[0];
      const readable = { in: [TEAM_ID, DESIGN_TEAM_ID] };

      expect(publicCircles.requests).toStrictEqual([
        expect.objectContaining({ circleId: TEAM_ID, connected: false }),
      ]);
      expect(harness.retrieveMemory.mock.calls.map(([options]) => options.scopes)).toEqual([
        SCOPES,
        [DESIGN_SCOPE],
      ]);
      expect(query).toMatchObject({
        where: {
          scopeKey: { in: [...SCOPES, DESIGN_SCOPE].map(scopeKey) },
          AND: [
            {},
            {},
            {
              provenance: {
                some: {
                  AND: [
                    { OR: [{ postId: null }, { post: { teamId: readable } }] },
                    { OR: [{ callId: null }, { call: { teamId: readable } }] },
                  ],
                },
              },
            },
          ],
        },
      });
      expect(context.indexOf("circle fact")).toBeLessThan(context.indexOf("design fact"));
    }),
  );

  it.effect("keeps this circle's facts first when public-circle facts crowd the background", () =>
    Effect.gen(function* () {
      publicCircles.scopes = [DESIGN_SCOPE];

      const ownIds = Array.from({ length: 8 }, (_, index) => `own-${index + 1}`);
      const publicIds = Array.from({ length: 10 }, (_, index) => `public-${index + 1}`);
      const harness = makeHarness({
        retrieve: ({ scopes }) =>
          Effect.succeed(
            (scopes.some((scope) => scopeKey(scope) === scopeKey(DESIGN_SCOPE))
              ? publicIds
              : ownIds
            ).map((id) => ({ id })),
          ),
        rows: [
          ...publicIds.map((id) =>
            memoryRow({ id, scopeKey: scopeKey(DESIGN_SCOPE), text: `Public ${id}` }),
          ),
          ...ownIds.map((id) => memoryRow({ id, text: `Own ${id}` })),
        ],
      });

      const context = Option.getOrThrow(yield* gather(harness.layer));
      const renderedIds = context
        .split("\n")
        .slice(1)
        .map((line) => line.match(/id=([^;]+)/u)?.[1]);

      expect(renderedIds).toEqual([...ownIds.slice(0, 6), ...publicIds.slice(0, 2)]);
    }),
  );

  it.effect("asks for no public circles in a connected circle", () =>
    Effect.gen(function* () {
      publicCircles.scopes = [DESIGN_SCOPE];

      const harness = makeHarness({ retrieve: scopedRetrieve, rows: SCOPED_ROWS });

      yield* gather(harness.layer, true);

      expect(publicCircles.requests).toStrictEqual([
        expect.objectContaining({ circleId: TEAM_ID, connected: true }),
      ]);
      expect(harness.retrieveMemory).toHaveBeenCalledTimes(1);
      expect(harness.retrieveMemory.mock.calls[0]?.[0]?.scopes).toStrictEqual([CIRCLE_SCOPE]);
    }),
  );

  it.effect("keeps workspace memory for a circle without a connection", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ retrieve: scopedRetrieve, rows: SCOPED_ROWS });

      const context = Option.getOrThrow(yield* gather(harness.layer));

      expect(harness.retrieveMemory.mock.calls[0]?.[0]?.scopes).toStrictEqual(SCOPES);
      expect(context).toContain("workspace fact");
    }),
  );

  it.effect("returns nothing when either memory feature gate is disabled", () =>
    Effect.gen(function* () {
      const harness = makeHarness();

      flags.memory = false;
      expect(yield* gather(harness.layer)).toEqual(Option.none());
      expect(harness.retrieveMemory).not.toHaveBeenCalled();
      expect(harness.findMember).not.toHaveBeenCalled();

      flags.memory = true;
      flags.extras = false;
      expect(yield* gather(harness.layer)).toEqual(Option.none());
      expect(harness.retrieveMemory).not.toHaveBeenCalled();
      expect(harness.findMember).not.toHaveBeenCalled();
    }),
  );

  it.effect("returns nothing on timeout or typed read failure", () =>
    Effect.gen(function* () {
      const stalledGate = makeHarness();
      flags.memoryStalls = true;
      const gateRunning = yield* Effect.fork(gather(stalledGate.layer));

      yield* TestClock.adjust("3 seconds");

      expect(yield* Fiber.join(gateRunning)).toEqual(Option.none());
      flags.memoryStalls = false;

      const stalled = makeHarness({ retrieve: () => Effect.never });
      const running = yield* Effect.fork(gather(stalled.layer));

      yield* TestClock.adjust("3 seconds");

      expect(yield* Fiber.join(running)).toEqual(Option.none());

      const failed = makeHarness({ retrieve: () => Effect.fail("memory index unavailable") });

      expect(yield* gather(failed.layer)).toEqual(Option.none());
    }),
  );

  it.effect("preserves defects from the optional memory lookup", () =>
    Effect.gen(function* () {
      const harness = makeHarness({ retrieve: () => Effect.dieMessage("unexpected bug") });
      const exit = yield* gather(harness.layer).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);

      if (Exit.isFailure(exit)) {
        expect(Cause.isDie(exit.cause)).toBe(true);
        expect(Cause.pretty(exit.cause)).toContain("unexpected bug");
      }
    }),
  );
});

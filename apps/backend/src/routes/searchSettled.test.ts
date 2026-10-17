import type { Context } from "effect";
import { HttpServerResponse } from "@effect/platform";
import { beforeEach, describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { searchSettledHandler } from "#routes/searchSettled";

const NO_CONTENT = 204;
const MEMORY_CREATED_AT = new Date("2026-09-19T00:00:00.000Z");
const DRAFT = "should billing move to the platform circle?";

const state = vi.hoisted(() => ({ extrasEnabled: true }));

vi.mock("#middleware/index", async () => {
  const paid = await import("#middleware/paid/definition");

  return { CurrentPaid: paid.CurrentPaid };
});

vi.mock("#memoryExtrasFlag", async () => {
  const effect = await import("effect");

  return { memoryExtrasEnabled: () => effect.Effect.succeed(state.extrasEnabled) };
});

const memories = [
  {
    createdAt: MEMORY_CREATED_AT,
    id: "mem_1",
    kind: "knowledge" as const,
    sources: [{ label: "Post: Billing rewrite", permalink: "https://example.com/post" }],
    text: "Billing moved to the platform circle.",
  },
];

const provenance = [
  {
    memoryId: "mem_1",
    decisionId: "decision_1",
    postId: "post_9",
    decision: { titleText: "Billing moves to the platform circle" },
    post: { team: { slug: "engineering" } },
  },
];

const people = [
  {
    name: "Bruno",
    memberId: "member_2",
    member: true,
    facts: [{ id: "mem_2", text: "Bruno owns billing." }],
    relations: [{ subject: "bruno", relation: "owns", object: "billing", memoryId: "mem_2" }],
  },
];

const manyMemories = ["mem_1", "mem_2", "mem_3", "mem_4", "mem_5"].map((id) => ({
  createdAt: MEMORY_CREATED_AT,
  id,
  kind: "knowledge" as const,
  sources: [],
  text: `Fact ${id}.`,
}));

const manyProvenance = [
  ["mem_1", "decision_1"],
  ["mem_2", "decision_1"],
  ["mem_3", "decision_2"],
  ["mem_4", "decision_3"],
  ["mem_5", "decision_4"],
].map(([memoryId, decisionId]) => ({
  memoryId,
  decisionId,
  postId: "post_9",
  decision: { titleText: `Decision ${decisionId}` },
  post: { team: { slug: "engineering" } },
}));

const CALL_DECIDED_AT = new Date("2026-09-22T10:03:12.000Z");

const callDecisionMemory = {
  createdAt: MEMORY_CREATED_AT,
  id: "mem_call",
  kind: "decision" as const,
  sources: [],
  text: "Billing moves to the platform circle in October.",
};

const callLink = {
  memoryId: "mem_call",
  sourceKind: "call",
  externalRef: null,
  externalUrl: null,
  quote: "Let's move billing over in October.",
  observedAt: CALL_DECIDED_AT,
  codingSession: null,
  connectorResource: null,
  conversation: null,
  post: { id: "post_7", team: { slug: "engineering" } },
  reply: null,
  callSegmentSeq: 12,
  callSegmentStartMs: 192_000,
  call: {
    id: "call_1",
    title: "Launch sync",
    post: { id: "post_7", aiGeneratedTitle: "Billing plan", team: { slug: "engineering" } },
  },
};

const paid = new Paid({
  paid: true,
  org: { id: "org_1", name: "Reintersect" },
  member: {
    id: "member_1",
    role: "owner",
    userId: "user_1",
    organizationId: "org_1",
    createdAt: new Date(0),
  },
  session: { userId: "user_1", activeOrganizationId: "org_1" },
  user: { id: "user_1", email: "owner@example.com" },
});

const retrieved = vi.fn();
const foundPeople = vi.fn();

interface FixtureOptions {
  readonly links?: ReadonlyArray<unknown>;
  readonly memories?: ReadonlyArray<unknown>;
  readonly people?: ReadonlyArray<unknown>;
  readonly provenance?: ReadonlyArray<unknown>;
}

const fixture = (options: FixtureOptions = {}) =>
  Layer.mergeAll(
    Layer.succeed(CurrentPaid, paid),
    Layer.succeed(PosthogService, {} as Context.Tag.Service<typeof PosthogService>),
    Layer.succeed(AgentMemory, {
      retrieve: (request: unknown) => {
        retrieved(request);

        return Effect.succeed(options.memories ?? memories);
      },
      entities: {
        findPeople: (request: unknown) => {
          foundPeople(request);

          return Effect.succeed(options.people ?? people);
        },
      },
    } as unknown as Context.Tag.Service<typeof AgentMemory>),
    Layer.succeed(PrismaService, {
      teamMember: { findMany: () => Effect.succeed([{ teamId: "team_1" }]) },
      agentMemoryProvenance: {
        findMany: ({ where }: { readonly where: { readonly decisionId?: unknown } }) =>
          Effect.succeed(
            where.decisionId === undefined ? (options.links ?? []) : (options.provenance ?? []),
          ),
      },
    } as unknown as Context.Tag.Service<typeof PrismaService>),
  );

const settledFor = (options: FixtureOptions = {}) =>
  searchSettledHandler({ payload: { query: DRAFT } } as Parameters<
    typeof searchSettledHandler
  >[0]).pipe(Effect.provide(fixture(options)));

const isNothingSettled = (response: unknown) =>
  HttpServerResponse.isServerResponse(response) && response.status === NO_CONTENT;

describe("searchSettled", () => {
  beforeEach(() => {
    state.extrasEnabled = true;
    retrieved.mockClear();
    foundPeople.mockClear();
  });

  it.effect("returns the settled decision and the person who owns the topic", () =>
    Effect.gen(function* () {
      const response = yield* settledFor({ provenance });

      expect(isNothingSettled(response)).toBe(false);
      expect(response).toMatchObject({
        decisions: [
          {
            kind: "decision",
            decisionId: "decision_1",
            postId: "post_9",
            teamSlug: "engineering",
            title: "Billing moves to the platform circle",
            permalink: expect.stringContaining("/circles/engineering/conversation/post_9"),
          },
        ],
        owners: [
          { memberId: "member_2", name: "Bruno", fact: "Bruno owns billing.", memoryId: "mem_2" },
        ],
      });
      expect(retrieved).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          hops: 0,
          limit: 8,
          query: DRAFT,
          scopes: [
            { kind: "member", organizationId: "org_1", memberId: "member_1" },
            { kind: "circle", organizationId: "org_1", teamId: "team_1" },
            { kind: "workspace", organizationId: "org_1" },
          ],
        }),
      );
      expect(foundPeople).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ excludeMemberIds: paid.member.id, limit: 2, topic: DRAFT }),
      );
    }),
  );

  it.effect("keeps three decisions at most and never repeats one", () =>
    Effect.gen(function* () {
      const response = yield* settledFor({
        memories: manyMemories,
        provenance: manyProvenance,
        people: [],
      });

      expect(response).toMatchObject({
        decisions: [
          { decisionId: "decision_1" },
          { decisionId: "decision_2" },
          { decisionId: "decision_3" },
        ],
      });
    }),
  );

  it.effect("settles a decision a call made, citing the moment it was said", () =>
    Effect.gen(function* () {
      const response = yield* settledFor({
        memories: [callDecisionMemory, ...memories],
        links: [callLink, { ...callLink, call: null, observedAt: MEMORY_CREATED_AT }],
        provenance,
        people: [],
      });

      expect(response).toStrictEqual({
        decisions: [
          {
            kind: "call",
            memoryId: "mem_call",
            callId: "call_1",
            title: "Billing moves to the platform circle in October.",
            permalink: `${appUrl}/circles/engineering/conversation/post_7/call/call_1/summary?source=citation&segment=12`,
            decidedOn: CALL_DECIDED_AT.getTime(),
            sourceLabel: "Call · Launch sync · 3:12",
            quote: "Let's move billing over in October.",
          },
          expect.objectContaining({ kind: "decision", decisionId: "decision_1" }),
        ],
        owners: [],
      });
    }),
  );

  it.effect("skips a decision memory whose newest source is not a call", () =>
    Effect.gen(function* () {
      const response = yield* settledFor({
        memories: [callDecisionMemory],
        links: [{ ...callLink, call: null, sourceKind: "post" }, callLink],
        people: [],
      });

      expect(isNothingSettled(response)).toBe(true);
    }),
  );

  it.effect("stays quiet when no memory carries a decision and nobody is a member", () =>
    Effect.gen(function* () {
      const response = yield* settledFor({
        people: [{ ...people[0], memberId: null, member: false }],
      });

      expect(isNothingSettled(response)).toBe(true);
    }),
  );

  it.effect("stays quiet without touching the store when the memory extras are off", () =>
    Effect.gen(function* () {
      state.extrasEnabled = false;

      expect(isNothingSettled(yield* settledFor({ provenance }))).toBe(true);
      expect(retrieved).not.toHaveBeenCalled();
      expect(foundPeople).not.toHaveBeenCalled();
    }),
  );
});

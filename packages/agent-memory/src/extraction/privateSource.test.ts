import type { MemoryScope, MemorySubject } from "#schema/index";
import type { IndexedMemoryHit } from "#search/types";
import type { MemoryExtractionSource } from "#source/types";
import type { MemoryValidationCode } from "./invariants";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Schema } from "effect";
import { MemoryRepositoryAccessAllowAll } from "#access/repositoryAccess";
import { allowedScopesForMember } from "#access/scopes";
import { scopeKey } from "#schema/index";
import { retrieveMemories } from "#search/retrieve";
import { recordMemories } from "#store/record";
import { decodeMemoryExtraction } from "./decode";
import { projectMemorySource } from "./projection";
import { MemoryExtractionWireSchema } from "./schemas";

const NOW = new Date("2026-09-14T09:00:00.000Z");

const PRIVATE_TEAM_ID = "privateimportcircle0001";

const connectorMessage = (handle: string, eventId: string, authorMemberId: string) => ({
  handle,
  kind: "connector" as const,
  externalRef: "discord:leads:2026-09-12",
  eventId,
  externalUrl: "https://app.reintersect.com/circles/leads/discord",
  authorMemberId,
});

const source = {
  mode: { personalExtraction: false, sourceKind: "circle_conversation", privateSource: true },
  currentDate: "2026-09-14",
  workspace: { name: "Reintersect", profile: null },
  people: [
    { handle: "m1", name: "Bruno St John", isOwner: false },
    { handle: "m2", name: "Devin Alvarez", isOwner: false },
  ],
  peopleProfiles: [],
  members: [{ handle: "m3", name: "Fabia Moreno" }],
  circles: [
    { handle: "c1", name: "Leads", isPrimary: true, profile: null },
    { handle: "c2", name: "General", isPrimary: false, profile: null },
  ],
  repositories: [],
  existingMemories: [
    {
      handle: "e1",
      text: "The billing reconciliation job runs at 04:00 UTC every day.",
      kind: "knowledge",
      scope: { kind: "workspace" },
      status: "current",
      recordedOn: "2026-08-20",
    },
    {
      handle: "e2",
      text: "The leads pipeline review happens every Monday morning.",
      kind: "knowledge",
      scope: { kind: "circle", circleHandle: "c1" },
      status: "current",
      recordedOn: "2026-08-21",
    },
  ],
  priorMessages: [],
  newMessages: [
    {
      handle: "s1",
      from: "m1",
      role: "person",
      observedOn: "2026-09-12",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "We are moving the billing reconciliation job to 06:00 UTC from next week, and Devin takes over the leads pipeline review.",
      servingRequestOf: null,
    },
    {
      handle: "s2",
      from: "m2",
      role: "person",
      observedOn: "2026-09-12",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "I prefer the leads review on Tuesdays so the weekend numbers are settled.",
      servingRequestOf: null,
    },
  ],
  identities: {
    organizationId: REINTERSECT_ORG_ID,
    members: [
      { handle: "m1", memberId: BRUNO_MEMBER_ID },
      { handle: "m2", memberId: "member_devin" },
      { handle: "m3", memberId: FABIA_MEMBER_ID },
    ],
    circleIds: [
      { handle: "c1", teamId: PRIVATE_TEAM_ID },
      { handle: "c2", teamId: "team_general" },
    ],
    repositoryIds: [],
    memoryIds: [
      { handle: "e1", memoryId: "memory_workspace" },
      { handle: "e2", memoryId: "memory_circle" },
    ],
    messageIds: [
      connectorMessage("s1", "archive_1", BRUNO_MEMBER_ID),
      connectorMessage("s2", "archive_2", "member_devin"),
    ],
  },
} satisfies MemoryExtractionSource;

const openSource: MemoryExtractionSource = {
  ...source,
  mode: { personalExtraction: false, sourceKind: "circle_conversation" },
};

const withoutCircles: MemoryExtractionSource = {
  ...source,
  circles: [],
  identities: { ...source.identities, circleIds: [] },
};

interface DecodeOptions {
  readonly source?: MemoryExtractionSource;
  readonly clarifications?: ReadonlyArray<unknown>;
}

const decode = (memories: ReadonlyArray<unknown>, options: DecodeOptions = {}) => {
  const decodedSource = options.source ?? source;
  const { registry, identities } = projectMemorySource(decodedSource);

  return decodeMemoryExtraction({
    wire: Schema.decodeUnknownSync(MemoryExtractionWireSchema)({
      memories,
      clarifications: options.clarifications ?? [],
    }),
    source: decodedSource,
    registry,
    identities,
    mode: decodedSource.mode,
    now: NOW,
  });
};

const memory = (overrides: Record<string, unknown> = {}) => ({
  text: "The billing reconciliation job moves to 06:00 UTC from the week of 21 September 2026.",
  kind: "knowledge",
  salience: "useful",
  scope: { kind: "workspace" },
  aboutMember: null,
  validUntil: null,
  dueOn: null,
  tag: null,
  operation: "add",
  supersedes: null,
  sources: [{ messageHandle: "s1", quote: null }],
  entities: [],
  relations: [],
  ...overrides,
});

const codes = (issues: ReadonlyArray<{ readonly code: MemoryValidationCode }>) =>
  Array.map(issues, (issue) => issue.code);

const PRIVATE_CIRCLE_SCOPE = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: PRIVATE_TEAM_ID,
} satisfies MemoryScope;

const NO_DROPS = { secret: 0, invalid: 0, duplicate: 0, blockedByForget: 0 };

const workspaceRoleFact = {
  handle: "e3",
  text: "Bruno runs the leads pipeline review.",
  kind: "work_state",
  scope: { kind: "workspace" },
  status: "current",
  recordedOn: "2026-08-22",
} satisfies MemoryExtractionSource["existingMemories"][number];

describe("decodeMemoryExtraction from a private source", () => {
  it("keeps a repository memory in the source's circle without asking for a repair", () => {
    const result = decode([memory({ scope: { kind: "repository", repositoryHandle: "r1" } })]);

    expect(codes(result.issues)).toStrictEqual(["private_source_rescoped"]);
    expect(Array.map(result.operations, ({ memory: { scope } }) => scope)).toStrictEqual([
      PRIVATE_CIRCLE_SCOPE,
    ]);
    expect(result.repairable).toBe(false);
  });

  it("keeps only member scope when the source's circle is not offered", () => {
    const result = decode(
      [
        memory(),
        memory({
          text: "Devin prefers the leads review on Tuesdays once the weekend numbers settle.",
          kind: "preference",
          scope: { kind: "member", memberHandle: "m2" },
          aboutMember: "m2",
          sources: [{ messageHandle: "s2", quote: null }],
        }),
      ],
      { source: withoutCircles },
    );

    expect(codes(result.issues)).toStrictEqual(["private_source_dropped"]);
    expect(Array.map(result.operations, ({ memory: { scope } }) => scope.kind)).toStrictEqual([
      "member",
    ]);
    expect(result.repairable).toBe(false);
    expect(result.dropped).toStrictEqual({ ...NO_DROPS, invalid: 1 });
  });

  it("supersedes a memory inside the source's own circle", () => {
    const result = decode([
      memory({
        text: "Devin runs the leads pipeline review every Monday morning from September 2026.",
        scope: { kind: "circle", circleHandle: "c1" },
        aboutMember: "m2",
        operation: "supersede",
        supersedes: "e2",
      }),
    ]);

    expect(result.issues).toStrictEqual([]);
    expect(result.operations[0]).toMatchObject({
      operation: "supersede",
      supersedesId: "memory_circle",
      memory: { scope: PRIVATE_CIRCLE_SCOPE },
    });
  });

  it("adds instead of retiring a workspace role fact from a private source", () => {
    const withRoleFact: MemoryExtractionSource = {
      ...source,
      existingMemories: [...source.existingMemories, workspaceRoleFact],
      identities: {
        ...source.identities,
        memoryIds: [...source.identities.memoryIds, { handle: "e3", memoryId: "memory_role" }],
      },
    };
    const result = decode(
      [
        memory({
          text: "Devin runs the leads pipeline review from the week of 21 September 2026.",
          kind: "work_state",
          scope: { kind: "circle", circleHandle: "c1" },
          aboutMember: "m1",
          operation: "supersede",
          supersedes: "e3",
        }),
      ],
      { source: withRoleFact },
    );

    expect(codes(result.issues)).toStrictEqual(["private_source_supersede_outside"]);
    expect(result.issues[0]?.path).toStrictEqual(["memories", 0, "supersedes"]);
    expect(result.operations).toStrictEqual([
      expect.objectContaining({
        operation: "add",
        memory: expect.objectContaining({ scope: PRIVATE_CIRCLE_SCOPE }),
      }),
    ]);
    expect(result.repairable).toBe(false);
  });

  it("drops a clarification that involves someone outside the source", () => {
    const clarification = (newHolder: string, candidates: ReadonlyArray<string>) => ({
      kind: "role_handover",
      role: "leads review",
      newHolder,
      candidates,
      question: "You wrote that the leads review is moving. Who hands it over?",
    });
    const result = decode([], {
      clarifications: [clarification("m3", ["m1"]), clarification("m2", ["m1"])],
    });

    expect(codes(result.issues)).toStrictEqual(["clarification_private_source"]);
    expect(result.clarifications).toHaveLength(1);
    expect(result.clarifications[0]).toMatchObject({
      newHolderMemberId: "member_devin",
      candidateMemberIds: [BRUNO_MEMBER_ID],
    });
  });

  it("leaves every scope open when the source is not private", () => {
    const result = decode(
      [
        memory(),
        memory({
          text: "Devin takes over the leads pipeline review from the week of 21 September 2026.",
          scope: { kind: "circle", circleHandle: "c2" },
        }),
      ],
      { source: openSource },
    );

    expect(result.issues).toStrictEqual([]);
    expect(Array.map(result.operations, ({ memory: { scope } }) => scope.kind)).toStrictEqual([
      "workspace",
      "circle",
    ]);
  });

  it("moves a workspace memory into the source's circle without a repair", () => {
    const result = decode([memory()]);

    expect(codes(result.issues)).toStrictEqual(["private_source_rescoped"]);
    expect(result.repairable).toBe(false);
    expect(result.operations[0]?.memory.scope).toStrictEqual(PRIVATE_CIRCLE_SCOPE);
    expect(result.dropped).toStrictEqual(NO_DROPS);
  });

  it("still asks for a repair when a rescoped memory breaks another rule", () => {
    const result = decode([
      memory({
        text: "Bruno is moving flat at the end of September 2026.",
        kind: "personal",
      }),
    ]);

    expect(codes(result.issues)).toContain("private_source_rescoped");
    expect(result.repairable).toBe(true);
  });
});

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const FABIA: MemorySubject = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const seedPrivateCircle = Effect.flatMap(PrismaService, (db) =>
  Effect.zipRight(
    db.team.create({
      data: {
        id: PRIVATE_TEAM_ID,
        name: "Leads",
        emoji: "🔒",
        slug: "leads-private-import",
        visibility: "private",
        orgId: REINTERSECT_ORG_ID,
        createdAt: NOW,
        head: { create: { createdAt: NOW } },
      },
    }),
    db.teamMember.create({
      data: { teamId: PRIVATE_TEAM_ID, memberId: BRUNO_MEMBER_ID, role: "member" },
    }),
  ),
);

const indexedHit = (id: string): IndexedMemoryHit => ({
  id,
  kind: "knowledge",
  scopeKind: "circle",
  scopeKey: scopeKey(PRIVATE_CIRCLE_SCOPE),
  status: "current",
  text: "Indexed copy that hydration replaces",
  entities: [],
  salience: "useful",
  createdAt: Math.floor(NOW.getTime() / 1000),
  lastUsedAt: 0,
  useCount: 0,
  validUntil: 4_102_444_800,
  _rankingScore: 0.9,
});

const recallFor = (subject: MemorySubject) =>
  Effect.flatMap(allowedScopesForMember({ subject }), (scopes) =>
    retrieveMemories({
      keywordOnly: true,
      query: "when does billing reconciliation run",
      scopes,
      subject,
    }).pipe(Effect.map((memories) => ({ scopes, memories }))),
  );

describe("a private-source memory across members", () => {
  it.effect(
    "is recalled by a member of the private circle and never by someone outside it",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* seedPrivateCircle;

        const decoded = decode([memory({ scope: { kind: "circle", circleHandle: "c1" } })]);
        const recorded = yield* recordMemories({
          extractionVersion: "test",
          operations: decoded.operations,
          organizationId: REINTERSECT_ORG_ID,
        });
        const [memoryId] = Array.map(recorded.added, ({ id }) => id);

        yield* meilisearch.setSearchResponses([
          [indexedHit(memoryId ?? "")],
          [indexedHit(memoryId ?? "")],
        ]);

        const member = yield* recallFor(BRUNO);
        const outsider = yield* recallFor(FABIA);

        expect(memoryId).toBeDefined();
        expect(member.scopes).toContainEqual(PRIVATE_CIRCLE_SCOPE);
        expect(Array.map(member.memories, ({ id }) => id)).toStrictEqual([memoryId]);
        expect(outsider.scopes).not.toContainEqual(PRIVATE_CIRCLE_SCOPE);
        expect(outsider.memories).toStrictEqual([]);
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            createAllDbsLayer({ seed: true }),
            MeilisearchTestLayer,
            MemoryRepositoryAccessAllowAll,
          ),
        ),
      ),
    { timeout: 60_000 },
  );
});

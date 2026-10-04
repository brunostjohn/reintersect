import type { MemoryScope } from "@reintersect/agent-memory";
import type { RenderedMemoryEntry } from "#memory/types";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Effect, HashMap, Layer } from "effect";
import { beforeEach, vi } from "vitest";
import {
  buildConversationMemorySource,
  memoryPersonalExtraction,
} from "#memory/conversationSource";
import { GithubCoding } from "#services/githubCoding";

const stubs = vi.hoisted(() => ({
  buildMemoryScopeInputs: vi.fn(),
  memoryRepositoryCandidates: vi.fn(),
}));

vi.mock("#memory/scopes", () => ({ buildMemoryScopeInputs: stubs.buildMemoryScopeInputs }));

vi.mock("#memory/repositoryScopes", () => ({
  memoryRepositoryCandidates: stubs.memoryRepositoryCandidates,
}));

vi.mock("#memory/sourceMessages", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { assembleMemorySource: () => EffectRuntime.succeed({}) };
});

vi.mock("#memory/toolEvidence", () => ({ collectRepositoryToolEvidence: () => [] }));

beforeEach(() => {
  stubs.buildMemoryScopeInputs.mockReset();
  stubs.buildMemoryScopeInputs.mockReturnValue(
    Effect.succeed({ handleByRepositoryId: HashMap.empty(), repositories: [], scopes: [] }),
  );
  stubs.memoryRepositoryCandidates.mockReset();
  stubs.memoryRepositoryCandidates.mockReturnValue(
    Effect.succeed([{ repositoryId: "904812", label: "reintersect/reintersect" }]),
  );
});

const OWNER_MEMBER_ID = "member-owner";
const CONVERSATION_ID = "conversation-1";

const conversation = (overrides: Record<string, unknown> = {}) =>
  ({
    id: CONVERSATION_ID,
    memberId: OWNER_MEMBER_ID,
    hasMultipleParticipants: false,
    purpose: "chat",
    sharedWithCircles: [],
    initiatedFromPost: null,
    _count: { sharedWithMembers: 0, sharedWithCircles: 0 },
    ...overrides,
  }) as Parameters<typeof memoryPersonalExtraction>[0]["conversation"];

const entry = (authorMemberId: string | null) =>
  ({
    placement: "new",
    eventId: "a1",
    sortPath: "a1",
    role: authorMemberId === null ? "agent" : "person",
    authorMemberId,
    servingRequestOfMemberId: null,
    observedOn: "2026-09-14T09:00:00.000Z",
    context: false,
    evidenceFor: null,
    repositoryHandle: null,
    text: "Something worth remembering about the week.",
    identity: {
      kind: "agentConversation",
      conversationId: CONVERSATION_ID,
      messageId: null,
      eventId: "a1",
      authorMemberId,
    },
  }) satisfies RenderedMemoryEntry;

describe("memoryPersonalExtraction", () => {
  it("is on for a private chat the owner is alone in", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation(),
        entries: [entry(OWNER_MEMBER_ID), entry(null)],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(true);
  });

  it("is off once the conversation is shared with a member", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation({ _count: { sharedWithMembers: 1, sharedWithCircles: 0 } }),
        entries: [entry(OWNER_MEMBER_ID)],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(false);
  });

  it("is off once the conversation is shared with a circle", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation({ _count: { sharedWithMembers: 0, sharedWithCircles: 1 } }),
        entries: [entry(OWNER_MEMBER_ID)],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(false);
  });

  it("is off for an execute run", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation({ purpose: "execute" }),
        entries: [entry(OWNER_MEMBER_ID)],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(false);
  });

  it("is off when somebody other than the owner wrote in the window", () => {
    expect(
      memoryPersonalExtraction({
        conversation: conversation(),
        entries: [entry(OWNER_MEMBER_ID), entry("member-other")],
        ownerMemberId: OWNER_MEMBER_ID,
      }),
    ).toBe(false);
  });
});

describe("buildConversationMemorySource", () => {
  const OWNER = { memberId: OWNER_MEMBER_ID, orgId: "org-1", userId: "user-1" };
  const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: OWNER.orgId };
  const MEMBER_SCOPE: MemoryScope = {
    kind: "member",
    organizationId: OWNER.orgId,
    memberId: OWNER_MEMBER_ID,
  };
  const circleScope = (teamId: string): MemoryScope => ({
    kind: "circle",
    organizationId: OWNER.orgId,
    teamId,
  });
  const GRANTED = [MEMBER_SCOPE, WORKSPACE_SCOPE, circleScope("circle-1"), circleScope("circle-2")];

  const layer = (connectedTeamIds: ReadonlyArray<string>) =>
    Layer.mergeAll(
      Layer.succeed(AgentMemory, {
        access: { allowedScopesForConversation: () => Effect.succeed(GRANTED) },
      } as never),
      Layer.succeed(PrismaService, {
        teamConnectionPeer: {
          findMany: () =>
            Effect.succeed(
              connectedTeamIds.map((teamId) => ({
                id: `peer-${teamId}`,
                teamId,
                connection: { peers: [{ id: `peer-${teamId}` }, { id: "peer-slack" }] },
              })),
            ),
        },
      } as never),
      Layer.succeed(MemoryRepositoryAccess, {} as never),
      Layer.succeed(GithubCoding, {} as never),
    );

  const build = (connectedTeamIds: ReadonlyArray<string>) =>
    buildConversationMemorySource({
      conversation: conversation({ initiatedFromPost: { teamId: "circle-1" } }),
      currentDate: "2026-09-14",
      entries: [entry(OWNER_MEMBER_ID)],
      events: [],
      owner: OWNER,
      priorEntries: [],
      sensitiveValues: [],
    }).pipe(Effect.provide(layer(connectedTeamIds)));

  it.effect("writes a connected circle's chat to the workspace, never to any circle", () =>
    Effect.gen(function* () {
      yield* build(["circle-1"]);

      expect(stubs.memoryRepositoryCandidates).not.toHaveBeenCalled();
      expect(stubs.buildMemoryScopeInputs).toHaveBeenCalledWith(
        expect.objectContaining({
          allowed: [WORKSPACE_SCOPE],
          personalExtraction: false,
          repositoryCandidates: [],
        }),
      );
    }),
  );

  it.effect("keeps the full grant when the conversation's circle is not connected", () =>
    Effect.gen(function* () {
      yield* build([]);

      expect(stubs.buildMemoryScopeInputs).toHaveBeenCalledWith(
        expect.objectContaining({
          allowed: GRANTED,
          personalExtraction: true,
          repositoryCandidates: [{ repositoryId: "904812", label: "reintersect/reintersect" }],
        }),
      );
    }),
  );
});

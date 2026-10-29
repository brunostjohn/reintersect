import type {
  MemoryExtractionSource,
  MemoryNewMessageSource,
  MemorySourceMode,
} from "#source/types";
import type { MemoryValidationCode } from "./invariants";
import { Array, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { MAX_CORE_MEMORIES_PER_RUN } from "#schema/salience";
import { EXTRACTION_PROMPT_VERSION } from "#versions";
import { decodeMemoryExtraction } from "./decode";
import { projectMemorySource } from "./projection";
import {
  MAX_MEMORIES_PER_RUN,
  MAX_MEMORIES_PER_SCOPE_PER_RUN,
  MAX_REPOSITORY_MEMORIES_PER_RUN,
  MemoryExtractionWireSchema,
} from "./schemas";

const NOW = new Date("2026-09-14T09:00:00.000Z");

const source = {
  mode: { personalExtraction: true, sourceKind: "agent_chat" },
  currentDate: "2026-09-14",
  workspace: { name: "Reintersect", profile: null },
  people: [
    { handle: "m1", name: "Bruno", isOwner: true },
    { handle: "m2", name: "Devin", isOwner: false },
  ],
  peopleProfiles: [],
  members: [],
  circles: [{ handle: "c1", name: "Design", isPrimary: true, profile: null }],
  repositories: [
    {
      handle: "r1",
      label: "reintersect/reintersect",
      defaultBranch: "dev",
      origin: "sandbox",
      profile: null,
    },
  ],
  existingMemories: [
    {
      handle: "e1",
      text: "Bruno keeps pull requests under 500 lines of source.",
      kind: "preference",
      scope: { kind: "member", memberHandle: "m1" },
      status: "current",
      recordedOn: "2026-09-01",
    },
    {
      handle: "e2",
      text: "The Reintersect search index rebuild runs weekly.",
      kind: "knowledge",
      scope: { kind: "workspace" },
      status: "superseded",
      recordedOn: "2026-08-01",
    },
    {
      handle: "e3",
      text: "Bruno's mother Ana lives in Lisbon and visits every month.",
      kind: "personal",
      scope: { kind: "member", memberHandle: "m1" },
      status: "forgotten",
      recordedOn: "2026-08-02",
    },
    {
      handle: "e4",
      text: "The billing reconciliation job runs at 04:00 UTC every day.",
      kind: "knowledge",
      scope: { kind: "workspace" },
      status: "current",
      recordedOn: "2026-08-20",
    },
  ],
  priorMessages: [
    {
      handle: "p1",
      from: "m1",
      role: "person",
      observedOn: "2026-09-10",
      text: "Earlier context that is never extracted from.",
    },
  ],
  newMessages: [
    {
      handle: "s1",
      from: "m1",
      role: "person",
      observedOn: "2026-09-12",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "I keep PRs under 750 lines of source and split them otherwise. The agent memory rewrite ships this week.",
      servingRequestOf: null,
    },
    {
      handle: "s2",
      from: null,
      role: "agent",
      observedOn: "2026-09-12",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "The billing reconciliation job runs at 04:00 UTC every day.",
      servingRequestOf: "m1",
    },
    {
      handle: "s3",
      from: null,
      role: "system",
      observedOn: "2026-09-12",
      context: true,
      evidenceFor: null,
      repositoryHandle: null,
      text: "Execute brief: build the agent memory package.",
      servingRequestOf: null,
    },
    {
      handle: "s4",
      from: null,
      role: "tool",
      observedOn: "2026-09-13",
      context: false,
      evidenceFor: "repository",
      repositoryHandle: "r1",
      text: "[command] pnpm test\n[exit 1]\nTestcontainers cannot find a Docker runtime unless DOCKER_HOST points at the Colima socket.",
      servingRequestOf: null,
    },
  ],
  identities: {
    organizationId: "org_1",
    members: [
      { handle: "m1", memberId: "member_1" },
      { handle: "m2", memberId: "member_2" },
    ],
    circleIds: [{ handle: "c1", teamId: "team_1" }],
    repositoryIds: [{ handle: "r1", repositoryId: "904812" }],
    memoryIds: [
      { handle: "e1", memoryId: "memory_1" },
      { handle: "e2", memoryId: "memory_2" },
      { handle: "e3", memoryId: "memory_3" },
      { handle: "e4", memoryId: "memory_4" },
    ],
    messageIds: [
      {
        handle: "s1",
        kind: "agentConversation",
        conversationId: "conversation_1",
        messageId: "message_1",
        eventId: "event_1",
        authorMemberId: "member_1",
      },
      {
        handle: "s2",
        kind: "agentConversation",
        conversationId: "conversation_1",
        messageId: "message_2",
        eventId: "event_2",
        authorMemberId: null,
      },
      {
        handle: "s3",
        kind: "agentConversation",
        conversationId: "conversation_1",
        messageId: null,
        eventId: "event_3",
        authorMemberId: null,
      },
      {
        handle: "s4",
        kind: "codingCommand",
        conversationId: "conversation_1",
        codingCommandId: "command_1",
        authorMemberId: null,
      },
    ],
  },
} satisfies MemoryExtractionSource;

interface DecodeOptions {
  readonly source?: MemoryExtractionSource;
  readonly mode?: MemorySourceMode;
  readonly clarifications?: ReadonlyArray<unknown>;
}

const decode = (memories: ReadonlyArray<unknown>, options: DecodeOptions = {}) => {
  const decodedSource = options.source ?? source;
  const wire = Schema.decodeUnknownSync(MemoryExtractionWireSchema)({
    memories,
    clarifications: options.clarifications ?? [],
  });
  const { registry, identities } = projectMemorySource(decodedSource);

  return decodeMemoryExtraction({
    wire,
    source: decodedSource,
    registry,
    identities,
    mode: options.mode ?? decodedSource.mode,
    now: NOW,
  });
};

const memory = (overrides: Record<string, unknown> = {}) => ({
  text: "Bruno keeps PRs under 750 lines of source and splits them otherwise.",
  kind: "preference",
  salience: "detail",
  scope: { kind: "member", memberHandle: "m1" },
  aboutMember: "m1",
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

describe("decodeMemoryExtraction", () => {
  it("records an add and a supersede with resolved ids and provenance", () => {
    const result = decode([
      memory({
        text: "Bruno keeps PRs under 750 lines of source and splits them otherwise.",
        sources: [{ messageHandle: "s1", quote: "I keep PRs under 750 lines of source" }],
        operation: "supersede",
        supersedes: "e1",
      }),
      memory({
        text: "The Reintersect agent memory rewrite ships in the week of 14 September 2026.",
        kind: "work_state",
        scope: { kind: "workspace" },
        aboutMember: null,
        validUntil: "2026-10-01",
      }),
    ]);

    expect(result.issues).toStrictEqual([]);
    expect(result.repairable).toBe(false);
    expect(result.dropped).toStrictEqual({
      secret: 0,
      invalid: 0,
      duplicate: 0,
      blockedByForget: 0,
    });
    expect(result.operations).toHaveLength(2);
    expect(result.operations[0]).toStrictEqual({
      operation: "supersede",
      supersedesId: "memory_1",
      memory: {
        scope: { kind: "member", organizationId: "org_1", memberId: "member_1" },
        kind: "preference",
        text: "Bruno keeps PRs under 750 lines of source and splits them otherwise.",
        aboutMemberId: "member_1",
        validUntil: null,
        dueAt: null,
        tag: null,
        salience: "detail",
        entities: [],
        relations: [],
        provenance: [
          {
            source: {
              sourceKind: "agentConversation",
              conversationId: "conversation_1",
              userMessageId: "message_1",
              assistantMessageId: undefined,
              eventId: "event_1",
            },
            authorMemberId: "member_1",
            observedAt: new Date("2026-09-12"),
            quote: "I keep PRs under 750 lines of source",
          },
        ],
        extractionVersion: EXTRACTION_PROMPT_VERSION,
        recordedAt: new Date("2026-09-12"),
      },
    });
    expect(result.operations[1]).toMatchObject({
      operation: "add",
      memory: {
        scope: { kind: "workspace", organizationId: "org_1" },
        aboutMemberId: null,
        validUntil: new Date("2026-10-01T00:00:00.000Z"),
      },
    });
  });

  it("records repository memories from command evidence", () => {
    const result = decode([
      memory({
        text: "Testcontainers in reintersect/reintersect needs DOCKER_HOST pointing at the Colima socket before pnpm test passes.",
        kind: "knowledge",
        scope: { kind: "repository", repositoryHandle: "r1" },
        aboutMember: null,
        sources: [{ messageHandle: "s4", quote: null }],
      }),
    ]);

    expect(result.issues).toStrictEqual([]);
    expect(result.operations[0]).toMatchObject({
      operation: "add",
      memory: {
        scope: {
          kind: "repository",
          organizationId: "org_1",
          repositoryId: "904812",
          repositoryFullName: "reintersect/reintersect",
        },
        provenance: [
          {
            source: {
              sourceKind: "codingCommand",
              conversationId: "conversation_1",
              codingCommandId: "command_1",
            },
            authorMemberId: null,
            quote: null,
          },
        ],
      },
    });
  });

  it("records a circle knowledge memory about one person as its subject", () => {
    const result = decode([
      memory({
        text: "Devin owns the Reintersect billing service and reviews every payment change.",
        kind: "knowledge",
        scope: { kind: "circle", circleHandle: "c1" },
        aboutMember: "m2",
        entities: [{ name: "Devin", type: "person", memberHandle: "m2", aliases: [] }],
      }),
    ]);

    expect(result.issues).toStrictEqual([]);
    expect(result.repairable).toBe(false);
    expect(result.operations[0]).toMatchObject({
      operation: "add",
      memory: {
        scope: { kind: "circle", organizationId: "org_1", teamId: "team_1" },
        kind: "knowledge",
        aboutMemberId: "member_2",
        entities: [{ name: "Devin", type: "person", memberId: "member_2" }],
      },
    });
  });

  it("keeps a circle memory whose subject handle names nobody and records no subject", () => {
    const result = decode([
      memory({
        text: "The Reintersect billing service is reviewed before every release.",
        kind: "knowledge",
        scope: { kind: "circle", circleHandle: "c1" },
        aboutMember: "m9",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["unknown_about_member_handle"]);
    expect(result.repairable).toBe(false);
    expect(result.dropped).toStrictEqual({
      secret: 0,
      invalid: 0,
      duplicate: 0,
      blockedByForget: 0,
    });
    expect(result.operations[0]).toMatchObject({
      operation: "add",
      memory: { scope: { kind: "circle", organizationId: "org_1", teamId: "team_1" } },
    });
    expect(result.operations[0]?.memory.aboutMemberId).toBeNull();
  });

  it("drops a personal memory in a shared source and asks for a repair", () => {
    const result = decode(
      [
        memory({
          kind: "personal",
          text: "Bruno spent the weekend of 12 September 2026 walking in the Peak District.",
        }),
      ],
      { mode: { personalExtraction: false, sourceKind: "agent_chat" } },
    );

    expect(codes(result.issues)).toStrictEqual(["personal_kind_not_allowed"]);
    expect(result.operations).toStrictEqual([]);
    expect(result.repairable).toBe(true);
    expect(result.dropped.invalid).toBe(1);
  });

  it("drops a circle outside the permitted set", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "circle", circleHandle: "c2" },
        aboutMember: null,
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["unknown_circle_handle"]);
    expect(result.operations).toStrictEqual([]);
  });

  it("drops circle scope when the source may not write one", () => {
    const result = decode(
      [
        memory({
          kind: "knowledge",
          scope: { kind: "circle", circleHandle: "c1" },
          aboutMember: null,
        }),
      ],
      { source: { ...source, circles: [] } },
    );

    expect(codes(result.issues)).toStrictEqual(["circle_not_allowed"]);
  });

  describe("from a private source", () => {
    const privateSource = {
      ...source,
      mode: { personalExtraction: false, sourceKind: "circle_conversation", privateSource: true },
      circles: [
        { handle: "c1", name: "Design", isPrimary: true, profile: null },
        { handle: "c2", name: "Everyone", isPrimary: false, profile: null },
      ],
      identities: {
        ...source.identities,
        circleIds: [
          { handle: "c1", teamId: "team_1" },
          { handle: "c2", teamId: "team_2" },
        ],
      },
    } satisfies MemoryExtractionSource;
    const sharedFact = (scope: Record<string, unknown>) =>
      memory({
        text: "The agent memory rewrite ships in the week of 14 September 2026.",
        kind: "work_state",
        scope,
        aboutMember: null,
      });

    it("keeps a workspace memory in the source's own circle without a repair", () => {
      const result = decode([sharedFact({ kind: "workspace" })], { source: privateSource });

      expect(codes(result.issues)).toStrictEqual(["private_source_rescoped"]);
      expect(result.issues[0]?.path).toStrictEqual(["memories", 0, "scope"]);
      expect(Array.map(result.operations, (operation) => operation.memory.scope)).toStrictEqual([
        { kind: "circle", organizationId: "org_1", teamId: "team_1" },
      ]);
      expect(result.repairable).toBe(false);
    });

    it("refuses a circle wider than the one the source belongs to", () => {
      const result = decode([sharedFact({ kind: "circle", circleHandle: "c2" })], {
        source: privateSource,
      });

      expect(codes(result.issues)).toStrictEqual(["private_source_scope"]);
      expect(result.operations).toStrictEqual([]);
    });

    it("keeps the source's own circle and member scope", () => {
      const result = decode(
        [sharedFact({ kind: "circle", circleHandle: "c1" }), memory({ kind: "work_state" })],
        { source: privateSource },
      );

      expect(result.issues).toStrictEqual([]);
      expect(Array.map(result.operations, (operation) => operation.memory.scope)).toStrictEqual([
        { kind: "circle", organizationId: "org_1", teamId: "team_1" },
        { kind: "member", organizationId: "org_1", memberId: "member_1" },
      ]);
    });

    it("adds a circle memory instead of rewriting a workspace memory", () => {
      const result = decode(
        [
          memory({
            text: "The billing reconciliation job runs at 05:00 UTC every day.",
            kind: "knowledge",
            scope: { kind: "workspace" },
            aboutMember: null,
            operation: "supersede",
            supersedes: "e4",
          }),
        ],
        { source: privateSource },
      );

      expect(codes(result.issues)).toStrictEqual([
        "private_source_rescoped",
        "private_source_supersede_outside",
      ]);
      expect(result.operations).toStrictEqual([
        expect.objectContaining({
          operation: "add",
          memory: expect.objectContaining({
            scope: { kind: "circle", organizationId: "org_1", teamId: "team_1" },
          }),
        }),
      ]);
      expect(result.repairable).toBe(false);
    });
  });

  it("drops a repository memory that uses a kind repositories do not carry", () => {
    const result = decode([
      memory({
        kind: "preference",
        scope: { kind: "repository", repositoryHandle: "r1" },
        aboutMember: null,
        sources: [{ messageHandle: "s4", quote: null }],
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["repository_kind"]);
    expect(result.operations).toStrictEqual([]);
  });

  it("drops command-only evidence that is not about its repository", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        text: "Testcontainers needs a Docker runtime before the integration tests will start.",
        sources: [{ messageHandle: "s4", quote: null }],
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["tool_evidence_scope"]);
  });

  it("drops a supersede that changes scope", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        operation: "supersede",
        supersedes: "e1",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["supersede_scope_mismatch"]);
  });

  it("drops a supersede into another person's member scope", () => {
    const result = decode(
      [
        memory({
          kind: "knowledge",
          scope: { kind: "member", memberHandle: "m2" },
          aboutMember: "m2",
          operation: "supersede",
          supersedes: "e9",
          text: "Devin prefers tabs over spaces in every repository he touches.",
        }),
      ],
      {
        source: {
          ...source,
          mode: { personalExtraction: false, sourceKind: "agent_chat" },
          existingMemories: [
            ...source.existingMemories,
            {
              handle: "e9",
              text: "Devin prefers spaces over tabs.",
              kind: "preference",
              scope: { kind: "member", memberHandle: "m2" },
              status: "current",
              recordedOn: "2026-09-01",
            },
          ],
          identities: {
            ...source.identities,
            memoryIds: [...source.identities.memoryIds, { handle: "e9", memoryId: "memory-e9" }],
          },
        },
      },
    );

    expect(codes(result.issues)).toContain("member_supersede_not_allowed");
    expect(result.operations).toStrictEqual([]);
  });

  it("drops a supersede of a memory that is no longer current", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        operation: "supersede",
        supersedes: "e2",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["supersede_target_retired"]);
  });

  it("lets the first memory claim a supersede target", () => {
    const result = decode([
      memory({
        text: "Bruno keeps PRs under 750 lines of source and splits them otherwise.",
        operation: "supersede",
        supersedes: "e1",
      }),
      memory({
        text: "Bruno splits any pull request that runs past 750 lines of source.",
        operation: "supersede",
        supersedes: "e1",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["supersede_duplicate_target"]);
    expect(result.operations).toStrictEqual([
      expect.objectContaining({ operation: "supersede", supersedesId: "memory_1" }),
    ]);
  });

  it("records a supersede that names no target as an add", () => {
    const result = decode([memory({ operation: "supersede", supersedes: null })]);

    expect(codes(result.issues)).toStrictEqual(["supersede_target_missing"]);
    expect(result.repairable).toBe(false);
    expect(result.operations).toStrictEqual([expect.objectContaining({ operation: "add" })]);
  });

  it("drops the handle an add had no business naming", () => {
    const result = decode([memory({ operation: "add", supersedes: "e1" })]);

    expect(codes(result.issues)).toStrictEqual(["supersede_target_on_add"]);
    expect(result.repairable).toBe(false);
    expect(result.operations).toStrictEqual([expect.objectContaining({ operation: "add" })]);
  });

  it("drops a memory that cites a background message", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        sources: [{ messageHandle: "s3", quote: null }],
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["unsupported_memory"]);
  });

  it("drops a memory that cites a prior message", () => {
    const result = decode([memory({ sources: [{ messageHandle: "p1", quote: null }] })]);

    expect(codes(result.issues)).toStrictEqual(["unknown_message_handle", "unsupported_memory"]);
  });

  it("keeps a memory whose quote is not verbatim and drops the quote", () => {
    const result = decode([
      memory({ sources: [{ messageHandle: "s1", quote: "Bruno likes small pull requests" }] }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["quote_not_verbatim"]);
    expect(result.repairable).toBe(false);
    expect(result.operations[0]).toMatchObject({
      memory: { provenance: [{ quote: null }] },
    });
  });

  it("keeps a memory whose quote carries a secret and drops the quote", () => {
    const messageWithSecret = {
      handle: "s5",
      from: "m1",
      role: "person",
      observedOn: "2026-09-12",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "The staging database lives at postgres://app:S3cr3tP4ss@db.internal:5432/staging and only QA uses it.",
      servingRequestOf: null,
    } satisfies MemoryNewMessageSource;
    const result = decode(
      [
        memory({
          text: "The Reintersect staging database is on db.internal and only QA writes to it.",
          kind: "knowledge",
          scope: { kind: "workspace" },
          aboutMember: null,
          sources: [
            { messageHandle: "s5", quote: "postgres://app:S3cr3tP4ss@db.internal:5432/staging" },
          ],
        }),
      ],
      {
        source: {
          ...source,
          newMessages: [...source.newMessages, messageWithSecret],
          identities: {
            ...source.identities,
            messageIds: [
              ...source.identities.messageIds,
              {
                handle: "s5",
                kind: "agentConversation",
                conversationId: "conversation_1",
                messageId: "message_5",
                eventId: "event_5",
                authorMemberId: "member_1",
              },
            ],
          },
        },
      },
    );

    expect(codes(result.issues)).toStrictEqual(["quote_contains_secret"]);
    expect(result.repairable).toBe(false);
    expect(result.operations).toHaveLength(1);
    expect(result.operations[0]).toMatchObject({ memory: { provenance: [{ quote: null }] } });
  });

  it("keeps the longer of two statements that say the same thing", () => {
    const result = decode([
      memory({ text: "Bruno keeps PRs under 750 lines of source and splits them otherwise." }),
      memory({ text: "  bruno KEEPS prs under 750 lines of source and splits them otherwise. " }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["duplicate_in_batch"]);
    expect(result.operations).toHaveLength(1);
    expect(result.dropped.duplicate).toBe(1);
  });

  it("drops a statement a current memory already carries", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        text: "The billing reconciliation job runs at 04:00 UTC every day.",
        sources: [{ messageHandle: "s2", quote: null }],
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["duplicate_of_existing"]);
    expect(result.dropped.duplicate).toBe(1);
  });

  it("never rewrites a memory someone forgot", () => {
    const result = decode([
      memory({
        kind: "personal",
        text: "Bruno's mother Ana lives in Lisbon and visits every month.",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["blocked_by_forget"]);
    expect(result.dropped.blockedByForget).toBe(1);
    expect(result.operations).toStrictEqual([]);
  });

  it("drops a memory that carries a credential", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "repository", repositoryHandle: "r1" },
        aboutMember: null,
        text: "The dev stack starts once MEILI_MASTER_KEY=hunter2hunter2 is exported.",
        sources: [{ messageHandle: "s4", quote: null }],
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["memory_contains_secret_shape"]);
    expect(result.repairable).toBe(false);
    expect(result.dropped.secret).toBe(1);
    expect(result.operations).toStrictEqual([]);
  });

  it("caps the memories one scope takes from a run", () => {
    const result = decode(
      Array.makeBy(MAX_MEMORIES_PER_SCOPE_PER_RUN + 1, (index) =>
        memory({ text: `Bruno owns the memory work item number ${index} this quarter.` }),
      ),
    );

    expect(codes(result.issues)).toStrictEqual(["scope_cap"]);
    expect(result.operations).toHaveLength(MAX_MEMORIES_PER_SCOPE_PER_RUN);
  });

  it("caps the repository memories a run records", () => {
    const result = decode(
      Array.makeBy(MAX_REPOSITORY_MEMORIES_PER_RUN + 1, (index) =>
        memory({
          kind: "knowledge",
          scope: { kind: "repository", repositoryHandle: "r1" },
          aboutMember: null,
          text: `Building reintersect/reintersect needs setup step number ${index} first.`,
          sources: [{ messageHandle: "s4", quote: null }],
        }),
      ),
    );

    expect(codes(result.issues)).toStrictEqual(["repository_cap"]);
    expect(result.operations).toHaveLength(MAX_REPOSITORY_MEMORIES_PER_RUN);
  });

  it("forces a member memory onto the person who owns the scope", () => {
    const result = decode([memory({ aboutMember: "m2" })]);

    expect(codes(result.issues)).toStrictEqual(["about_member_mismatch"]);
    expect(result.operations[0]).toMatchObject({ memory: { aboutMemberId: "member_1" } });
  });

  it("keeps a personal memory about a colleague in the owner's scope", () => {
    const result = decode([
      memory({
        text: "Devin is allergic to walnuts and avoids them at every team dinner.",
        kind: "personal",
        aboutMember: "m2",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual([]);
    expect(result.operations[0]).toMatchObject({
      memory: {
        scope: { kind: "member", organizationId: "org_1", memberId: "member_1" },
        aboutMemberId: "member_2",
      },
    });
  });

  it("records a personal memory about someone who is not in this workspace", () => {
    const result = decode([
      memory({
        text: "Bruno's partner Ines starts a new job at Farfetch on 1 October 2026.",
        kind: "personal",
        aboutMember: null,
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual([]);
    expect(result.operations[0]).toMatchObject({
      memory: {
        scope: { kind: "member", organizationId: "org_1", memberId: "member_1" },
        aboutMemberId: null,
      },
    });
  });

  it("makes a workspace member who wrote nothing the subject of a shared memory", () => {
    const directorySource = {
      ...source,
      mode: { personalExtraction: false, sourceKind: "circle_conversation" },
      members: [{ handle: "m3", name: "Austin Fell" }],
      identities: {
        ...source.identities,
        members: [...source.identities.members, { handle: "m3", memberId: "member_3" }],
      },
    } satisfies MemoryExtractionSource;
    const result = decode(
      [
        memory({
          text: "Austin Fell writes the weekly investor update for Reintersect from 14 September 2026.",
          kind: "knowledge",
          scope: { kind: "circle", circleHandle: "c1" },
          aboutMember: "m3",
        }),
      ],
      { source: directorySource },
    );

    expect(codes(result.issues)).toStrictEqual([]);
    expect(result.operations[0]).toMatchObject({
      memory: {
        scope: { kind: "circle", organizationId: "org_1", teamId: "team_1" },
        aboutMemberId: "member_3",
        provenance: [{ authorMemberId: "member_1" }],
      },
    });
  });

  it("refuses a member scope owned by a workspace member who wrote nothing", () => {
    const directorySource = {
      ...source,
      members: [{ handle: "m3", name: "Austin Fell" }],
      identities: {
        ...source.identities,
        members: [...source.identities.members, { handle: "m3", memberId: "member_3" }],
      },
    } satisfies MemoryExtractionSource;
    const result = decode(
      [
        memory({
          text: "Austin Fell writes the weekly investor update for Reintersect from 14 September 2026.",
          kind: "profile",
          scope: { kind: "member", memberHandle: "m3" },
          aboutMember: "m3",
        }),
      ],
      { source: directorySource },
    );

    expect(codes(result.issues)).toContain("unknown_member_handle");
    expect(result.operations).toStrictEqual([]);
  });

  it("drops an expiry a durable kind cannot carry", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        validUntil: "2026-12-01",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["valid_until_unsupported"]);
    expect(result.operations[0]).toMatchObject({ memory: { validUntil: null } });
  });

  it("drops a memory that expired before this run", () => {
    const result = decode([
      memory({ kind: "work_state", aboutMember: "m1", validUntil: "2026-09-13" }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["valid_until_past"]);
    expect(result.operations).toStrictEqual([]);
  });

  it("records the end of a standing as a durable fact instead of dropping it", () => {
    const result = decode([
      memory({
        text: "Devin no longer owns the billing reconciliation job as of 13 September 2026.",
        kind: "work_state",
        salience: "core",
        scope: { kind: "workspace" },
        aboutMember: "m2",
        validUntil: "2026-09-13",
        operation: "supersede",
        supersedes: "e4",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["ended_standing_valid_until"]);
    expect(result.dropped).toStrictEqual({
      secret: 0,
      invalid: 0,
      duplicate: 0,
      blockedByForget: 0,
    });
    expect(result.operations[0]).toMatchObject({
      operation: "supersede",
      supersedesId: "memory_4",
      memory: { validUntil: null },
    });
  });

  it("refuses an expiry that is shaped like a date but is not one", () => {
    const wire = (validUntil: string) =>
      Schema.decodeUnknownSync(MemoryExtractionWireSchema)({
        memories: [memory({ kind: "work_state", aboutMember: "m1", validUntil })],
        clarifications: [],
      });

    expect(() => wire("2026-13-01")).toThrow();
    expect(() => wire("2026-02-30")).toThrow();
    expect(wire("2026-02-28").memories[0]?.validUntil).toBe("2026-02-28");
  });

  it("carries a due date onto a commitment, past dates included, and leaves the rest undated", () => {
    const result = decode([
      memory({ kind: "commitment", aboutMember: "m1", dueOn: "2026-09-20" }),
      memory({
        text: "Bruno owes Devin the migration plan from 1 September 2026.",
        kind: "commitment",
        aboutMember: "m1",
        dueOn: "2026-09-01",
      }),
      memory({
        text: "Bruno takes the memory rewrite to production this quarter.",
        kind: "commitment",
        aboutMember: "m1",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual([]);
    expect(result.operations.map((operation) => operation.memory.dueAt)).toStrictEqual([
      new Date("2026-09-20T00:00:00.000Z"),
      new Date("2026-09-01T00:00:00.000Z"),
      null,
    ]);
  });

  it("drops a due date a kind that is never due cannot carry", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        dueOn: "2026-12-01",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["due_on_unsupported"]);
    expect(result.operations[0]).toMatchObject({ memory: { dueAt: null } });
  });

  it("carries a work_state due date beside an expiry so a dated reversion survives", () => {
    const result = decode([
      memory({
        text: "Bruno runs the notifications rewrite until 30 November 2026.",
        kind: "work_state",
        aboutMember: "m1",
        validUntil: "2026-11-30",
      }),
      memory({
        text: "The notifications rewrite returns to its owner after 30 November 2026.",
        kind: "work_state",
        aboutMember: "m1",
        dueOn: "2026-11-30",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual([]);
    expect(
      result.operations.map((operation) => [operation.memory.validUntil, operation.memory.dueAt]),
    ).toStrictEqual([
      [new Date("2026-11-30T00:00:00.000Z"), null],
      [null, new Date("2026-11-30T00:00:00.000Z")],
    ]);
  });

  it("keeps the answer_style tag on the owner's own preference", () => {
    const result = decode([memory({ salience: "core", tag: "answer_style" })]);

    expect(codes(result.issues)).toStrictEqual([]);
    expect(result.operations[0]).toMatchObject({ memory: { tag: "answer_style" } });
  });

  it("repairs a tag outside a preference in the owner's own member scope", () => {
    const result = decode([
      memory({
        text: "The Reintersect search index rebuild runs nightly.",
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        tag: "answer_style",
      }),
      memory({
        text: "The Design circle keeps pull requests under 750 lines of source.",
        scope: { kind: "circle", circleHandle: "c1" },
        aboutMember: null,
        tag: "answer_style",
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["tag_unsupported", "tag_unsupported"]);
    expect(result.operations.map((operation) => operation.memory.tag)).toStrictEqual([null, null]);
  });

  it("keeps an alias the cited messages contain and repairs one they do not", () => {
    const result = decode([
      memory({
        text: "Bruno keeps PRs under 750 lines of source and splits them otherwise.",
        entities: [
          {
            name: "PRs",
            type: "other",
            memberHandle: null,
            aliases: ["lines of source", "the diff"],
          },
        ],
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["alias_not_in_text"]);
    expect(result.repairable).toBe(false);
    expect(result.operations[0]).toMatchObject({
      memory: {
        entities: [
          {
            normalizedName: "prs",
            aliases: [{ alias: "lines of source", normalized: "lines of source" }],
          },
        ],
      },
    });
  });

  it("drops a memory that is too short to stand alone", () => {
    const result = decode([memory({ text: "Bruno ships." })]);

    expect(codes(result.issues)).toStrictEqual(["text_length"]);
  });

  it("carries the stated salience and the resolved graph onto the write", () => {
    const result = decode([
      memory({
        text: "Bruno keeps PRs under 750 lines of source and splits them otherwise.",
        salience: "core",
        entities: [
          { name: "Bruno", type: "person", memberHandle: "m1", aliases: [] },
          { name: "PRs", type: "other", memberHandle: null, aliases: [] },
        ],
        relations: [{ subject: "Bruno", relation: "Caps", object: "PRs" }],
      }),
    ]);

    expect(result.issues).toStrictEqual([]);
    expect(result.operations[0]).toMatchObject({
      memory: {
        salience: "core",
        entities: [
          {
            name: "Bruno",
            normalizedName: "bruno",
            type: "person",
            memberId: "member_1",
            aliases: [],
          },
          { name: "PRs", normalizedName: "prs", type: "other", memberId: null, aliases: [] },
        ],
        relations: [
          {
            subjectName: "Bruno",
            subjectNormalized: "bruno",
            relation: "caps",
            objectName: "PRs",
            objectNormalized: "prs",
          },
        ],
      },
    });
  });

  it("normalises a missing salience down to detail", () => {
    const result = decode([memory({ salience: null })]);

    expect(codes(result.issues)).toStrictEqual(["salience_unknown"]);
    expect(result.operations[0]).toMatchObject({ memory: { salience: "detail" } });
  });

  it("drops a memory whose entity name carries a credential", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        text: "The staging deploy reads its GitHub token from ghp_0123456789abcdefghij at run time.",
        sources: [{ messageHandle: "s2", quote: null }],
        entities: [
          { name: "ghp_0123456789abcdefghij", type: "other", memberHandle: null, aliases: [] },
        ],
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["memory_contains_secret_shape"]);
    expect(result.dropped.secret).toBe(1);
  });

  it("drops a memory whose relation name carries a credential", () => {
    const result = decode([
      memory({
        kind: "knowledge",
        scope: { kind: "workspace" },
        aboutMember: null,
        text: "The Reintersect staging deploy reads its GitHub token from Vault at run time.",
        sources: [{ messageHandle: "s2", quote: null }],
        entities: [
          { name: "Reintersect", type: "organisation", memberHandle: null, aliases: [] },
          { name: "Vault", type: "system", memberHandle: null, aliases: [] },
        ],
        relations: [
          {
            subject: "Reintersect",
            relation: "ghp_0123456789abcdefghij",
            object: "Vault",
          },
        ],
      }),
    ]);

    expect(codes(result.issues)).toStrictEqual(["memory_contains_secret_shape"]);
    expect(result.dropped.secret).toBe(1);
  });

  it("caps the memories one run records", () => {
    const result = decode(
      Array.makeBy(MAX_MEMORIES_PER_RUN + 1, (index) =>
        memory({
          scope: index % 2 === 0 ? { kind: "member", memberHandle: "m1" } : { kind: "workspace" },
          kind: index % 2 === 0 ? "preference" : "knowledge",
          aboutMember: index % 2 === 0 ? "m1" : null,
          text: `Bruno owns the memory work item number ${index} this quarter.`,
        }),
      ),
    );

    expect(codes(result.issues)).toStrictEqual(["run_cap"]);
    expect(result.operations).toHaveLength(MAX_MEMORIES_PER_RUN);
  });

  it("demotes every core memory past the tenth of a run", () => {
    const result = decode(
      Array.makeBy(MAX_CORE_MEMORIES_PER_RUN + 2, (index) =>
        memory({
          salience: "core",
          text: `Bruno owns the memory work item number ${index} this quarter.`,
        }),
      ),
    );

    expect(codes(result.issues)).toStrictEqual(["core_salience_cap", "core_salience_cap"]);
    expect(Array.map(result.operations, (operation) => operation.memory.salience)).toStrictEqual([
      ...Array.makeBy(MAX_CORE_MEMORIES_PER_RUN, () => "core"),
      "useful",
      "useful",
    ]);
  });

  it("returns nothing for an empty extraction", () => {
    const result = decode([]);

    expect(result).toStrictEqual({
      operations: [],
      clarifications: [],
      issues: [],
      dropped: { secret: 0, invalid: 0, duplicate: 0, blockedByForget: 0 },
      repairable: false,
    });
  });
});

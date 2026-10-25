import type { MemoryEntityType } from "#schema/entity";
import type { MemoryScopeKind } from "#schema/scope";
import type { MemoryExtractionSource } from "#source/types";
import type { MemoryEntityWire, MemoryRelationWire } from "./schemas";
import { Array, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { MAX_ENTITIES_PER_MEMORY, MAX_RELATIONS_PER_MEMORY } from "#schema/entity";
import { resolveMemoryGraph } from "./entities";
import { projectMemorySource } from "./projection";
import { createMemoryResolutionContext } from "./resolve";
import { MemoryEntityWireSchema } from "./schemas";

const PATH = ["memories", 0] as const;

const source = {
  mode: { personalExtraction: true, sourceKind: "agent_chat" },
  currentDate: "2026-09-14",
  workspace: { name: "Reintersect", profile: null },
  people: [
    { handle: "m1", name: "Bruno St John", isOwner: true },
    { handle: "m2", name: "Zoë Carter", isOwner: false },
  ],
  peopleProfiles: [],
  members: [{ handle: "m3", name: "Austin Fell" }],
  circles: [],
  repositories: [],
  existingMemories: [],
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
      text: "Devin owns Meilisearch indexing.",
      servingRequestOf: null,
    },
  ],
  identities: {
    organizationId: "org_1",
    members: [
      { handle: "m1", memberId: "member_1" },
      { handle: "m2", memberId: "member_2" },
      { handle: "m3", memberId: "member_3" },
    ],
    circleIds: [],
    repositoryIds: [],
    memoryIds: [],
    messageIds: [
      {
        handle: "s1",
        kind: "agentConversation",
        conversationId: "conversation_1",
        messageId: "message_1",
        eventId: "event_1",
        authorMemberId: "member_1",
      },
    ],
  },
} satisfies MemoryExtractionSource;

const { identities, registry } = projectMemorySource(source);
const context = createMemoryResolutionContext({ source, registry, identities });

interface GraphOptions {
  readonly text?: string;
  readonly entities?: ReadonlyArray<MemoryEntityWire>;
  readonly relations?: ReadonlyArray<MemoryRelationWire>;
  readonly scopeKind?: MemoryScopeKind;
  readonly sourceTexts?: ReadonlyArray<string>;
}

const TEXT = "Bruno St John owns Meilisearch indexing at Reintersect on 11 September 2026.";

const resolve = ({
  text = TEXT,
  entities = [],
  relations = [],
  scopeKind = "member",
  sourceTexts = [],
}: GraphOptions) =>
  resolveMemoryGraph({ context, entities, relations, path: PATH, scopeKind, sourceTexts, text });

interface EntityOverrides {
  readonly name?: string;
  readonly type?: MemoryEntityType;
  readonly memberHandle?: string | null;
}

const entity = (overrides: EntityOverrides): MemoryEntityWire =>
  Schema.decodeUnknownSync(MemoryEntityWireSchema)({
    name: "Meilisearch",
    type: "system",
    memberHandle: null,
    aliases: [],
    ...overrides,
  });

const codes = (issues: ReturnType<typeof resolve>["issues"]) =>
  Array.map(issues, (issue) => issue.code);

describe("resolveMemoryGraph", () => {
  it("keeps entities the memory's own text spells out", () => {
    const graph = resolve({
      entities: [
        entity({ name: "Bruno St John", type: "person", memberHandle: "m1" }),
        entity({ name: "Meilisearch" }),
        entity({ name: "Reintersect", type: "organisation" }),
      ],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.entities).toStrictEqual([
      {
        name: "Bruno St John",
        normalizedName: "bruno st john",
        type: "person",
        memberId: "member_1",
        aliases: [],
      },
      {
        name: "Meilisearch",
        normalizedName: "meilisearch",
        type: "system",
        memberId: null,
        aliases: [],
      },
      {
        name: "Reintersect",
        normalizedName: "reintersect",
        type: "organisation",
        memberId: null,
        aliases: [],
      },
    ]);
  });

  it("drops an entity the text never names", () => {
    const graph = resolve({ entities: [entity({ name: "Typesense" })] });

    expect(codes(graph.issues)).toStrictEqual(["entity_name_not_in_text"]);
    expect(graph.entities).toStrictEqual([]);
  });

  it("matches a name whose accents the text carries", () => {
    const graph = resolve({
      text: "Zoë Carter reviews every Meilisearch change.",
      entities: [entity({ name: "Zoë Carter", type: "person", memberHandle: "m2" })],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.entities[0]).toMatchObject({
      normalizedName: "zoe carter",
      memberId: "member_2",
      aliases: [],
    });
  });

  it("matches a name beyond the first 120 characters of a long memory", () => {
    const graph = resolve({
      text: `Reintersect keeps every pull request under 750 lines of source, splits anything longer into a stack, and reviews each branch before it merges, which is why ${"the team "}rebuilt Meilisearch indexing.`,
      entities: [entity({ name: "Meilisearch" })],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.entities).toHaveLength(1);
  });

  it("keeps the first spelling when one name repeats", () => {
    const graph = resolve({
      entities: [entity({ name: "Meilisearch" }), entity({ name: "meilisearch" })],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.entities).toStrictEqual([
      {
        name: "Meilisearch",
        normalizedName: "meilisearch",
        type: "system",
        memberId: null,
        aliases: [],
      },
    ]);
  });

  it("keeps the linked spelling when one name repeats", () => {
    const graph = resolve({
      entities: [
        entity({ name: "Bruno St John", type: "person", memberHandle: null }),
        entity({ name: "Bruno St John", type: "person", memberHandle: "m1" }),
      ],
    });

    expect(graph.entities).toStrictEqual([
      {
        name: "Bruno St John",
        normalizedName: "bruno st john",
        type: "person",
        memberId: "member_1",
        aliases: [],
      },
    ]);
  });

  it("links a person the memory names by their first name only", () => {
    const graph = resolve({
      text: "Bruno owns Meilisearch indexing at Reintersect.",
      entities: [entity({ name: "Bruno", type: "person", memberHandle: "m1" })],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.entities).toStrictEqual([
      { name: "Bruno", normalizedName: "bruno", type: "person", memberId: "member_1", aliases: [] },
    ]);
  });

  it("keeps the roster spelling of a person the memory names in short form", () => {
    const graph = resolve({
      text: "Bruno owns Meilisearch indexing at Reintersect.",
      entities: [entity({ name: "Bruno St John", type: "person", memberHandle: "m1" })],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.entities).toStrictEqual([
      {
        name: "Bruno St John",
        normalizedName: "bruno st john",
        type: "person",
        memberId: "member_1",
        aliases: [],
      },
    ]);
  });

  it("keeps an entity written in a script Latin letters cannot spell", () => {
    const graph = resolve({
      text: "田中太郎 reviews every Meilisearch change with Ελένη.",
      entities: [
        entity({ name: "田中太郎", type: "person", memberHandle: null }),
        entity({ name: "Ελένη", type: "person", memberHandle: null }),
      ],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(Array.map(graph.entities, (found) => found.normalizedName)).toStrictEqual([
      "田中太郎",
      "ελενη",
    ]);
  });

  it("keeps an entity whose handle names somebody else and drops the handle", () => {
    const graph = resolve({
      entities: [entity({ name: "Bruno St John", type: "person", memberHandle: "m2" })],
    });

    expect(codes(graph.issues)).toStrictEqual(["entity_member_mismatch"]);
    expect(graph.entities).toStrictEqual([
      {
        name: "Bruno St John",
        normalizedName: "bruno st john",
        type: "person",
        memberId: null,
        aliases: [],
      },
    ]);
  });

  it("names a workspace member who wrote nothing in the source", () => {
    const graph = resolve({
      text: "Austin Fell writes the weekly investor update for Reintersect.",
      entities: [entity({ name: "Austin Fell", type: "person", memberHandle: "m3" })],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.entities[0]).toMatchObject({ name: "Austin Fell", memberId: "member_3" });
  });

  it("keeps an entity whose handle is not a person in this source", () => {
    const graph = resolve({
      entities: [entity({ name: "Bruno St John", type: "person", memberHandle: "m9" })],
    });

    expect(codes(graph.issues)).toStrictEqual(["entity_member_mismatch"]);
    expect(graph.entities[0]).toMatchObject({ memberId: null });
  });

  it("keeps six entities and reports the rest", () => {
    const names = ["Bruno", "John", "Meilisearch", "Reintersect", "September", "2026", "owns"];
    const graph = resolve({ entities: Array.map(names, (name) => entity({ name })) });

    expect(graph.entities).toHaveLength(MAX_ENTITIES_PER_MEMORY);
    expect(codes(graph.issues)).toStrictEqual(["entities_cap"]);
  });

  it("rewrites a relation onto the canonical entity names", () => {
    const graph = resolve({
      entities: [
        entity({ name: "Bruno St John", type: "person", memberHandle: "m1" }),
        entity({ name: "Meilisearch" }),
      ],
      relations: [{ subject: "bruno st john", relation: "Owns", object: "Meilisearch" }],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.relations).toStrictEqual([
      {
        subjectName: "Bruno St John",
        subjectNormalized: "bruno st john",
        relation: "owns",
        objectName: "Meilisearch",
        objectNormalized: "meilisearch",
      },
    ]);
  });

  it("drops a relation that reaches outside this memory's entities", () => {
    const graph = resolve({
      entities: [entity({ name: "Meilisearch" })],
      relations: [{ subject: "Meilisearch", relation: "owned_by", object: "Devin Park" }],
    });

    expect(codes(graph.issues)).toStrictEqual(["relation_entity_unknown"]);
    expect(graph.relations).toStrictEqual([]);
  });

  it("drops a relation whose name runs past three words", () => {
    const graph = resolve({
      text: "Bruno St John is recovering from surgery and still reviews Meilisearch changes.",
      entities: [
        entity({ name: "Bruno St John", type: "person", memberHandle: "m1" }),
        entity({ name: "Meilisearch" }),
      ],
      relations: [
        { subject: "Bruno St John", relation: "is_recovering_from_surgery", object: "Meilisearch" },
      ],
    });

    expect(codes(graph.issues)).toStrictEqual(["relation_entity_unknown"]);
    expect(graph.relations).toStrictEqual([]);
  });

  it("keeps one copy of a triple the model repeats", () => {
    const graph = resolve({
      entities: [
        entity({ name: "Bruno St John", type: "person", memberHandle: "m1" }),
        entity({ name: "Meilisearch" }),
      ],
      relations: [
        { subject: "Bruno St John", relation: "owns", object: "Meilisearch" },
        { subject: "Bruno St John", relation: "OWNS", object: "meilisearch" },
      ],
    });

    expect(graph.issues).toStrictEqual([]);
    expect(graph.relations).toHaveLength(1);
  });

  it("keeps three relations and reports the rest", () => {
    const graph = resolve({
      entities: [
        entity({ name: "Bruno St John", type: "person", memberHandle: "m1" }),
        entity({ name: "Meilisearch" }),
        entity({ name: "Reintersect", type: "organisation" }),
        entity({ name: "September" }),
      ],
      relations: [
        { subject: "Bruno St John", relation: "owns", object: "Meilisearch" },
        { subject: "Bruno St John", relation: "works_at", object: "Reintersect" },
        { subject: "Meilisearch", relation: "runs_at", object: "Reintersect" },
        { subject: "Bruno St John", relation: "ships_in", object: "September" },
      ],
    });

    expect(graph.relations).toHaveLength(MAX_RELATIONS_PER_MEMORY);
    expect(codes(graph.issues)).toStrictEqual(["relations_cap"]);
  });

  it("drops every relation when the entity it needs was dropped", () => {
    const graph = resolve({
      entities: [entity({ name: "Typesense" }), entity({ name: "Meilisearch" })],
      relations: [{ subject: "Typesense", relation: "replaced_by", object: "Meilisearch" }],
    });

    expect(codes(graph.issues)).toStrictEqual([
      "entity_name_not_in_text",
      "relation_entity_unknown",
    ]);
    expect(graph.relations).toStrictEqual([]);
  });
});

describe("resolveMemoryGraph with outside people", () => {
  const withGuest = {
    ...source,
    people: [
      ...source.people,
      { handle: "g1", name: "Sam Lee", isOwner: false, external: true, personId: "person_sam" },
    ],
  } satisfies MemoryExtractionSource;
  const projected = projectMemorySource(withGuest);
  const guestContext = createMemoryResolutionContext({
    source: withGuest,
    registry: projected.registry,
    identities: projected.identities,
  });

  it("gives a person entity the Person of the outside speaker it names, and keeps ids out of the model input", () => {
    const graph = resolveMemoryGraph({
      context: guestContext,
      entities: [
        entity({ name: "Sam Lee", type: "person" }),
        entity({ name: "Northwind", type: "organisation" }),
      ],
      relations: [],
      path: PATH,
      scopeKind: "circle",
      sourceTexts: [],
      text: "Sam Lee will send Northwind's security questionnaire.",
    });

    expect(graph.entities).toStrictEqual([
      {
        name: "Sam Lee",
        normalizedName: "sam lee",
        type: "person",
        memberId: null,
        personId: "person_sam",
        aliases: [],
      },
      {
        name: "Northwind",
        normalizedName: "northwind",
        type: "organisation",
        memberId: null,
        aliases: [],
      },
    ]);
    expect(projected.modelInput.people).toStrictEqual([
      { handle: "m1", name: "Bruno St John", isOwner: true },
      { handle: "m2", name: "Zoë Carter", isOwner: false },
      { handle: "g1", name: "Sam Lee", isOwner: false, external: true },
    ]);
  });
});

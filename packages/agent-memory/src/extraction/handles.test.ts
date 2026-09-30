import type { MemoryExtractionSource } from "#source/types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { createMemoryHandleRegistry, MEMORY_HANDLE_PREFIXES, scopeHandleKey } from "./handles";

const source = {
  mode: { personalExtraction: true, sourceKind: "agent_chat" },
  currentDate: "2026-09-14",
  workspace: { name: "Reintersect", profile: null },
  people: [
    { handle: "m1", name: "Bruno", isOwner: true },
    { handle: "m2", name: "Devin", isOwner: false },
    { handle: "g1", name: "Ana Ferreira", isOwner: false, external: true },
  ],
  peopleProfiles: [],
  members: [{ handle: "m3", name: "Fabia" }],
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
      text: "Bruno keeps PRs under 750 lines of source.",
      kind: "preference",
      scope: { kind: "member", memberHandle: "m1" },
      status: "current",
      recordedOn: "2026-09-01",
    },
  ],
  priorMessages: [
    { handle: "p1", from: "m1", role: "person", observedOn: "2026-09-10", text: "Earlier." },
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
      text: "The rewrite ships this week.",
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
    memoryIds: [{ handle: "e1", memoryId: "memory_1" }],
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

describe("createMemoryHandleRegistry", () => {
  it("keeps one namespace per handle kind", () => {
    expect(MEMORY_HANDLE_PREFIXES).toStrictEqual({
      member: "m",
      guest: "g",
      circle: "c",
      repository: "r",
      memory: "e",
      message: "s",
    });
  });

  it.each([
    { kind: "member", handle: "m2" },
    { kind: "guest", handle: "g1" },
    { kind: "circle", handle: "c1" },
    { kind: "repository", handle: "r1" },
    { kind: "memory", handle: "e1" },
    { kind: "message", handle: "s1" },
  ] as const)("resolves the $kind handle $handle", ({ kind, handle }) => {
    const registry = createMemoryHandleRegistry(source);

    expect(Option.isSome(registry.resolve(kind, handle))).toBe(true);
    expect(Option.getOrThrow(registry.resolveAny(handle)).kind).toBe(kind);
  });

  it("carries the source entry as the resolution value", () => {
    const registry = createMemoryHandleRegistry(source);
    const resolution = Option.getOrThrow(registry.resolve("member", "m1"));

    expect(resolution).toStrictEqual({ kind: "member", person: source.people[0] });
  });

  it("keeps an external guest out of the member namespace", () => {
    const registry = createMemoryHandleRegistry(source);

    expect(registry.resolve("member", "g1")).toStrictEqual(Option.none());
    expect(Option.getOrThrow(registry.resolve("guest", "g1"))).toStrictEqual({
      kind: "guest",
      person: source.people[2],
    });
  });

  it("rejects a guest handle on a person who is not external", () => {
    expect(() =>
      createMemoryHandleRegistry({
        ...source,
        people: [...source.people, { handle: "g2", name: "Mara", isOwner: false }],
      }),
    ).toThrow();
  });

  it("never resolves a prior message handle", () => {
    const registry = createMemoryHandleRegistry(source);

    expect(registry.resolveAny("p1")).toStrictEqual(Option.none());
    expect(registry.resolve("message", "p1")).toStrictEqual(Option.none());
  });

  it("never resolves a handle outside the source", () => {
    const registry = createMemoryHandleRegistry(source);

    expect(registry.resolve("circle", "c2")).toStrictEqual(Option.none());
    expect(registry.resolve("member", "c1")).toStrictEqual(Option.none());
  });

  it("seals the registry so later work cannot extend it", () => {
    const registry = createMemoryHandleRegistry(source);

    expect(() =>
      registry.registerExplicit({
        kind: "member",
        handle: "m9",
        value: { kind: "member", person: source.people[0] },
      }),
    ).toThrow();
  });

  it("rejects a duplicate handle in the source", () => {
    expect(() =>
      createMemoryHandleRegistry({
        ...source,
        people: [...source.people, { handle: "m1", name: "Mara", isOwner: false }],
      }),
    ).toThrow();
  });

  it("resolves a workspace member who wrote nothing in the source", () => {
    const registry = createMemoryHandleRegistry(source);
    const resolution = Option.getOrThrow(registry.resolve("member", "m3"));

    expect(resolution).toStrictEqual({
      kind: "member",
      person: { handle: "m3", name: "Fabia", isOwner: false },
    });
  });

  it("rejects a workspace member whose handle a person already took", () => {
    expect(() =>
      createMemoryHandleRegistry({
        ...source,
        members: [{ handle: "m2", name: "Devin" }],
      }),
    ).toThrow();
  });

  it("keeps two workspace members with the same display name apart", () => {
    const registry = createMemoryHandleRegistry({
      ...source,
      members: [
        { handle: "m3", name: "Alex Kim" },
        { handle: "m4", name: "Alex Kim" },
      ],
    });

    expect(Option.isSome(registry.resolve("member", "m3"))).toBe(true);
    expect(Option.isSome(registry.resolve("member", "m4"))).toBe(true);
  });
});

describe("scopeHandleKey", () => {
  it.each([
    { scope: { kind: "member", memberHandle: "m1" }, key: "member:m1" },
    { scope: { kind: "circle", circleHandle: "c1" }, key: "circle:c1" },
    { scope: { kind: "repository", repositoryHandle: "r1" }, key: "repository:r1" },
    { scope: { kind: "workspace" }, key: "workspace" },
  ] as const)("keys the $scope.kind scope", ({ scope, key }) => {
    expect(scopeHandleKey(scope)).toBe(key);
  });
});

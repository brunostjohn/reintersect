import type { MemoryExtractionSource } from "#source/types";
import type { MemoryValidationIssue } from "./invariants";
import type { MemoryScopeWire } from "./schemas";
import { Array, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { projectMemorySource } from "./projection";
import {
  createMemoryResolutionContext,
  resolveAboutMember,
  resolveMemoryEvidence,
  resolveMemoryScope,
  resolveSupersedeTarget,
} from "./resolve";
import { MemoryScopeWireSchema, MemorySourceWireSchema } from "./schemas";

const source = {
  mode: { personalExtraction: false, sourceKind: "circle_conversation" },
  currentDate: "2026-09-23",
  workspace: { name: "Reintersect", profile: null },
  people: [
    { handle: "m1", name: "Bruno", isOwner: true },
    { handle: "m2", name: "Devin", isOwner: false },
    { handle: "m3", name: "Mara", isOwner: false },
  ],
  peopleProfiles: [],
  members: [],
  circles: [
    { handle: "c1", name: "Platform", isPrimary: true, profile: null },
    { handle: "c2", name: "Design", isPrimary: false, profile: null },
  ],
  repositories: [],
  existingMemories: [
    {
      handle: "e1",
      text: "Devin Alvarez owns the billing service.",
      kind: "profile",
      scope: { kind: "member", memberHandle: "m2" },
      status: "current",
      recordedOn: "2026-06-02",
    },
    {
      handle: "e2",
      text: "Devin Alvarez reviews payment changes on Mondays, when he has the time.",
      kind: "preference",
      scope: { kind: "member", memberHandle: "m2" },
      status: "current",
      recordedOn: "2026-06-03",
    },
    {
      handle: "e3",
      text: "The Platform circle rebuilds its search indexes nightly.",
      kind: "knowledge",
      scope: { kind: "circle", circleHandle: "c1" },
      status: "current",
      recordedOn: "2026-07-14",
    },
    {
      handle: "e4",
      text: "The Design circle reviews every marketing page before it ships.",
      kind: "knowledge",
      scope: { kind: "circle", circleHandle: "c2" },
      status: "current",
      recordedOn: "2026-07-15",
    },
  ],
  priorMessages: [],
  newMessages: [
    {
      handle: "s1",
      from: "m1",
      role: "person",
      observedOn: "2026-09-23",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "Mara owns billing from today and Devin is on the search platform.",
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
    circleIds: [
      { handle: "c1", teamId: "team_1" },
      { handle: "c2", teamId: "team_2" },
    ],
    repositoryIds: [],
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
    ],
  },
} satisfies MemoryExtractionSource;

const wireScopeOf = Schema.decodeUnknownSync(MemoryScopeWireSchema);
const sourceWireOf = Schema.decodeUnknownSync(MemorySourceWireSchema);

const CIRCLE_SCOPE = wireScopeOf({ kind: "circle", circleHandle: "c1" });

interface ResolveOptions {
  readonly handle: string;
  readonly wireScope: MemoryScopeWire;
  readonly aboutMemberHandle: string | null;
}

const resolve = ({ handle, wireScope, aboutMemberHandle }: ResolveOptions) => {
  const { registry, identities } = projectMemorySource(source);
  const context = createMemoryResolutionContext({ source, registry, identities });

  return resolveSupersedeTarget({
    context,
    handle,
    wireScope,
    aboutMemberHandle,
    path: ["memories", 0],
    alreadyClaimed: false,
  });
};

const codes = (issues: ReadonlyArray<MemoryValidationIssue>) =>
  Array.map(issues, (issue) => issue.code);

describe("resolveSupersedeTarget", () => {
  it("lets a circle memory replace its own subject's member scope role fact", () => {
    const resolved = resolve({
      handle: "e1",
      wireScope: CIRCLE_SCOPE,
      aboutMemberHandle: "m2",
    });

    expect(resolved.issues).toStrictEqual([]);
    expect(resolved.value).toBe("memory_1");
  });

  it("lets a workspace memory replace its own subject's member scope role fact", () => {
    const resolved = resolve({
      handle: "e1",
      wireScope: wireScopeOf({ kind: "workspace" }),
      aboutMemberHandle: "m2",
    });

    expect(resolved.issues).toStrictEqual([]);
    expect(resolved.value).toBe("memory_1");
  });

  it("refuses a member memory that replaces a circle memory", () => {
    const resolved = resolve({
      handle: "e3",
      wireScope: wireScopeOf({ kind: "member", memberHandle: "m1" }),
      aboutMemberHandle: "m1",
    });

    expect(codes(resolved.issues)).toStrictEqual(["supersede_scope_mismatch"]);
    expect(resolved.value).toBeNull();
  });

  it("refuses a circle memory that replaces another circle's memory", () => {
    const resolved = resolve({
      handle: "e4",
      wireScope: CIRCLE_SCOPE,
      aboutMemberHandle: "m2",
    });

    expect(codes(resolved.issues)).toStrictEqual(["supersede_scope_mismatch"]);
    expect(resolved.value).toBeNull();
  });

  it("refuses a circle memory that replaces its subject's preference", () => {
    const resolved = resolve({
      handle: "e2",
      wireScope: CIRCLE_SCOPE,
      aboutMemberHandle: "m2",
    });

    expect(codes(resolved.issues)).toStrictEqual(["supersede_scope_mismatch"]);
    expect(resolved.value).toBeNull();
  });

  it("refuses a circle memory that replaces another person's role fact", () => {
    const resolved = resolve({
      handle: "e1",
      wireScope: CIRCLE_SCOPE,
      aboutMemberHandle: "m3",
    });

    expect(codes(resolved.issues)).toStrictEqual(["supersede_scope_mismatch"]);
    expect(resolved.value).toBeNull();
  });

  it("refuses a circle memory with no subject that replaces a member scope role fact", () => {
    const resolved = resolve({ handle: "e1", wireScope: CIRCLE_SCOPE, aboutMemberHandle: null });

    expect(codes(resolved.issues)).toStrictEqual(["supersede_scope_mismatch"]);
    expect(resolved.value).toBeNull();
  });

  it("refuses a memory that replaces a fact in another person's member scope", () => {
    const resolved = resolve({
      handle: "e1",
      wireScope: wireScopeOf({ kind: "member", memberHandle: "m2" }),
      aboutMemberHandle: "m2",
    });

    expect(codes(resolved.issues)).toStrictEqual(["member_supersede_not_allowed"]);
    expect(resolved.value).toBeNull();
  });
});

const withDirectory = {
  ...source,
  members: [{ handle: "m4", name: "Fabia Moreno" }],
  identities: {
    ...source.identities,
    members: [...source.identities.members, { handle: "m4", memberId: "member_4" }],
  },
} satisfies MemoryExtractionSource;

const directoryContext = () => {
  const { registry, identities } = projectMemorySource(withDirectory);

  return createMemoryResolutionContext({ source: withDirectory, registry, identities });
};

describe("resolveAboutMember", () => {
  it("resolves a workspace member who wrote nothing in the source", () => {
    const resolved = resolveAboutMember({
      context: directoryContext(),
      handle: "m4",
      path: ["memories", 0],
    });

    expect(resolved.issues).toStrictEqual([]);
    expect(resolved.value).toBe("member_4");
  });

  it("keeps a name that matches nobody without a subject", () => {
    const resolved = resolveAboutMember({
      context: directoryContext(),
      handle: "m9",
      path: ["memories", 0],
    });

    expect(codes(resolved.issues)).toStrictEqual(["unknown_about_member_handle"]);
    expect(resolved.value).toBeNull();
  });
});

describe("resolveMemoryScope", () => {
  it("refuses a member scope owned by someone who only appears in the workspace directory", () => {
    const resolved = resolveMemoryScope({
      context: directoryContext(),
      wireScope: wireScopeOf({ kind: "member", memberHandle: "m4" }),
      path: ["memories", 0],
    });

    expect(codes(resolved.issues)).toStrictEqual(["unknown_member_handle"]);
    expect(resolved.value).toBeNull();
  });

  it("keeps a member scope owned by a person who wrote in the source", () => {
    const resolved = resolveMemoryScope({
      context: directoryContext(),
      wireScope: wireScopeOf({ kind: "member", memberHandle: "m1" }),
      path: ["memories", 0],
    });

    expect(resolved.issues).toStrictEqual([]);
    expect(resolved.value?.scope).toStrictEqual({
      kind: "member",
      organizationId: "org_1",
      memberId: "member_1",
    });
  });
});

describe("resolveMemoryEvidence", () => {
  it("attributes a memory about a workspace member to the person who wrote the message", () => {
    const resolved = resolveMemoryEvidence({
      context: directoryContext(),
      sources: [sourceWireOf({ messageHandle: "s1", quote: null })],
      path: ["memories", 0],
    });

    expect(resolved.issues).toStrictEqual([]);
    expect(
      Array.map(resolved.value.provenance, ({ authorMemberId }) => authorMemberId),
    ).toStrictEqual(["member_1"]);
    expect(Array.map(resolved.value.messages, ({ from }) => from)).toStrictEqual(["m1"]);
  });

  it("never lets a workspace member be the author of a message", () => {
    const peopleHandles = Array.map(withDirectory.people, (person) => person.handle);
    const directoryHandles = Array.map(withDirectory.members, (member) => member.handle);
    const messageHandles = Array.flatMap(withDirectory.newMessages, (message) =>
      message.from === null ? [] : [message.from],
    );

    expect(Array.intersection(peopleHandles, directoryHandles)).toStrictEqual([]);
    expect(Array.difference(messageHandles, peopleHandles)).toStrictEqual([]);
  });
});

const PRICING_RECORD_TEXT = [
  "Acme pricing (https://acme.test/pricing)",
  "kind: page",
  "site: Acme",
  "about: Plans and prices for Acme Cloud.",
  "excerpt: The Team plan costs $96 per seat per year.",
].join("\n");

const linkedSource = {
  ...source,
  newMessages: [
    {
      ...source.newMessages[0],
      text: `We are moving the design team onto the Acme Team plan next month.\n\n[links shared with this message]\n${PRICING_RECORD_TEXT}`,
    },
  ],
  identities: {
    ...source.identities,
    messageIds: [
      {
        handle: "s1",
        kind: "post",
        postId: "post_1",
        authorMemberId: "member_1",
        linkedRecords: [
          {
            externalRef: "web:https://acme.test/pricing",
            externalUrl: "https://acme.test/pricing",
            connectorResourceId: "resource_1",
            text: PRICING_RECORD_TEXT,
          },
        ],
      },
    ],
  },
} satisfies MemoryExtractionSource;

const linkedEvidence = (quotes: ReadonlyArray<string>) => {
  const { registry, identities } = projectMemorySource(linkedSource);

  return resolveMemoryEvidence({
    context: createMemoryResolutionContext({ source: linkedSource, registry, identities }),
    sources: Array.map(quotes, (quote) => sourceWireOf({ messageHandle: "s1", quote })),
    path: ["memories", 0],
  });
};

describe("resolveMemoryEvidence with linked records", () => {
  it("adds the linked record as connector provenance beside the post", () => {
    const resolved = linkedEvidence([
      "moving the design team onto the Acme Team plan",
      "The Team plan costs $96 per seat per year.",
    ]);

    expect(resolved.issues).toStrictEqual([]);
    expect(Array.map(resolved.value.provenance, (entry) => entry.source)).toStrictEqual([
      { sourceKind: "post", postId: "post_1" },
      { sourceKind: "post", postId: "post_1" },
      {
        sourceKind: "connector",
        externalRef: "web:https://acme.test/pricing",
        eventId: "post:post_1",
        externalUrl: "https://acme.test/pricing",
        connectorResourceId: "resource_1",
      },
    ]);
  });

  it("cites only the post when the quote is the person's own words", () => {
    const resolved = linkedEvidence(["moving the design team onto the Acme Team plan"]);

    expect(resolved.issues).toStrictEqual([]);
    expect(Array.map(resolved.value.provenance, (entry) => entry.source.sourceKind)).toStrictEqual([
      "post",
    ]);
  });

  it("flags a memory supported only by the linked page", () => {
    const resolved = linkedEvidence(["The Team plan costs $96 per seat per year."]);

    expect(codes(resolved.issues)).toStrictEqual(["page_only_support"]);
  });

  it("keeps a quote the person also wrote outside the linked page", () => {
    const resolved = linkedEvidence(["Team plan"]);

    expect(resolved.issues).toStrictEqual([]);
    expect(Array.map(resolved.value.provenance, (entry) => entry.source.sourceKind)).toStrictEqual([
      "post",
      "connector",
    ]);
  });
});

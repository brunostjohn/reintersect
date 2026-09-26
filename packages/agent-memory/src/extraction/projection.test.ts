import type { MemoryExtractionSource } from "#source/types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { projectMemorySource } from "./projection";

const source = {
  mode: { personalExtraction: false, sourceKind: "circle_conversation" },
  currentDate: "2026-09-14",
  workspace: { name: "Reintersect", profile: "The workspace ships an agent." },
  people: [{ handle: "m1", name: "Bruno", isOwner: false }],
  peopleProfiles: [{ handle: "m1", profile: "Bruno runs the agent work." }],
  members: [{ handle: "m2", name: "Fabia Moreno" }],
  circles: [{ handle: "c1", name: "Design", isPrimary: true, profile: null }],
  repositories: [
    {
      handle: "r1",
      label: "reintersect/reintersect",
      defaultBranch: "dev",
      origin: "named",
      profile: null,
    },
  ],
  existingMemories: [
    {
      handle: "e1",
      text: "The search index rebuild runs nightly.",
      kind: "knowledge",
      scope: { kind: "workspace" },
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
    organizationId: "org_secret",
    members: [{ handle: "m1", memberId: "member_secret" }],
    circleIds: [{ handle: "c1", teamId: "team_secret" }],
    repositoryIds: [{ handle: "r1", repositoryId: "904812" }],
    memoryIds: [{ handle: "e1", memoryId: "memory_secret" }],
    messageIds: [
      {
        handle: "s1",
        kind: "agentConversation",
        conversationId: "conversation_secret",
        messageId: "message_secret",
        eventId: "event_secret",
        authorMemberId: "member_secret",
      },
    ],
  },
} satisfies MemoryExtractionSource;

describe("projectMemorySource", () => {
  it("embeds every model-facing section", () => {
    const { modelInput } = projectMemorySource(source);

    expect(Object.keys(modelInput).sort()).toStrictEqual(
      [
        "circles",
        "currentDate",
        "existingMemories",
        "members",
        "mode",
        "newMessages",
        "peopleProfiles",
        "priorMessages",
        "repositories",
        "workspace",
        "people",
      ].sort(),
    );
  });

  it("passes reactions and the custom emoji legend through to the model", () => {
    const { modelInput } = projectMemorySource({
      ...source,
      workspace: {
        ...source.workspace,
        customEmoji: [{ name: ":ship_it:", meaning: "approved, ready to ship" }],
      },
      newMessages: source.newMessages.map((message) => ({
        ...message,
        reactions: [{ emoji: "👍", count: 2, by: ["m1", "m2"] }],
      })),
    });

    expect(modelInput.workspace.customEmoji).toStrictEqual([
      { name: ":ship_it:", meaning: "approved, ready to ship" },
    ]);
    expect(modelInput.newMessages[0]?.reactions).toStrictEqual([
      { emoji: "👍", count: 2, by: ["m1", "m2"] },
    ]);
  });

  it("leaks no persistent identifier into the model input", () => {
    const { modelInput } = projectMemorySource(source);
    const payload = JSON.stringify(modelInput);

    expect(payload).not.toContain("identities");
    for (const secret of [
      "org_secret",
      "member_secret",
      "team_secret",
      "904812",
      "memory_secret",
      "conversation_secret",
      "message_secret",
      "event_secret",
    ]) {
      expect(payload).not.toContain(secret);
    }
  });

  it("keeps a shared link block in the message and its identities out of the prompt", () => {
    const block = "[links shared with this message]\nAcme pricing (https://acme.test/pricing)";
    const linked = {
      ...source,
      newMessages: [{ ...source.newMessages[0], text: `The rewrite ships this week.\n\n${block}` }],
      identities: {
        ...source.identities,
        messageIds: [
          {
            handle: "s1",
            kind: "post",
            postId: "post_secret",
            authorMemberId: "member_secret",
            linkedRecords: [
              {
                externalRef: "web:https://acme.test/pricing",
                externalUrl: "https://acme.test/pricing",
                connectorResourceId: "resource_secret",
                text: "Acme pricing (https://acme.test/pricing)",
              },
            ],
          },
        ],
      },
    } satisfies MemoryExtractionSource;
    const { modelInput } = projectMemorySource(linked);
    const payload = JSON.stringify(modelInput);

    expect(modelInput.newMessages[0]?.text).toContain(block);
    expect(payload).not.toContain("linkedRecords");
    expect(payload).not.toContain("resource_secret");
    expect(payload).not.toContain("post_secret");
  });

  it("returns the identity map for the worker", () => {
    const { identities } = projectMemorySource(source);

    expect(identities).toStrictEqual(source.identities);
  });

  it("returns a registry built from the same handles", () => {
    const { registry } = projectMemorySource(source);

    expect(Option.isSome(registry.resolve("member", "m1"))).toBe(true);
    expect(Option.isSome(registry.resolve("memory", "e1"))).toBe(true);
  });
});

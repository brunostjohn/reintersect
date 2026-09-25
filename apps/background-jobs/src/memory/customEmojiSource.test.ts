import type { MemoryExtractionSource } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { withCustomEmojiLegend } from "#memory/customEmojiSource";

const message = (handle: string, text: string) => ({
  handle,
  from: "m1",
  role: "person" as const,
  observedOn: "2026-09-24",
  context: false,
  evidenceFor: null,
  repositoryHandle: null,
  text,
  servingRequestOf: null,
});

const source = {
  mode: { personalExtraction: true, sourceKind: "agent_chat" },
  currentDate: "2026-09-25",
  workspace: { name: "Reintersect", profile: null },
  people: [{ handle: "m1", name: "Bruno St John", isOwner: true }],
  peopleProfiles: [],
  members: [],
  circles: [],
  repositories: [],
  existingMemories: [],
  priorMessages: [
    {
      handle: "p1",
      from: null,
      role: "agent",
      observedOn: "2026-09-23",
      text: "Earlier :party_parrot: in the thread.",
    },
  ],
  newMessages: [
    {
      ...message("s1", "Release is Thursday :ship_it: :tada:"),
      reactions: [{ emoji: ":lgtm_team:", count: 1, by: ["m1"] }],
    },
  ],
  identities: {
    organizationId: "org-1",
    members: [{ handle: "m1", memberId: "member-1" }],
    circleIds: [],
    repositoryIds: [],
    memoryIds: [],
    messageIds: [],
  },
} satisfies MemoryExtractionSource;

const legendRow = (id: string, name: string, meaning: string | null) => ({
  id,
  name,
  activeName: name,
  meaning,
  caption: null,
  deletedAt: null,
});

const prismaLayer = (findMany: unknown) =>
  Layer.succeed(PrismaService, { customEmoji: { findMany } } as never);

describe("withCustomEmojiLegend", () => {
  it.effect("resolves shortcodes from new and prior messages and reactions into the legend", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        legendRow("emoji-1", "ship_it", "approved, ready to ship"),
        legendRow("emoji-2", "party_parrot", null),
        legendRow("emoji-3", "lgtm_team", "looks good to the team"),
      ]),
    );

    return Effect.gen(function* () {
      const withLegend = yield* withCustomEmojiLegend(source, { organizationId: "org-1" });

      expect(withLegend.workspace.customEmoji).toEqual([
        { name: ":ship_it:", meaning: "approved, ready to ship" },
        { name: ":party_parrot:", meaning: null },
        { name: ":lgtm_team:", meaning: "looks good to the team" },
      ]);
      expect(withLegend.newMessages).toEqual(source.newMessages);
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: "org-1",
            OR: expect.arrayContaining([
              { activeName: { in: ["ship_it", "party_parrot", "lgtm_team"] } },
            ]),
          }),
        }),
      );
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });

  it.effect("leaves the workspace untouched when no custom emoji appears", () => {
    const findMany = vi.fn(() => Effect.succeed([]));
    const plain = {
      ...source,
      priorMessages: [],
      newMessages: [message("s1", "Release is Thursday 🎉")],
    } satisfies MemoryExtractionSource;

    return Effect.gen(function* () {
      const withLegend = yield* withCustomEmojiLegend(plain, { organizationId: "org-1" });

      expect(withLegend.workspace).toEqual({ name: "Reintersect", profile: null });
      expect(withLegend.workspace).not.toHaveProperty("customEmoji");
      expect(findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });

  it.effect("resolves a legend entry from a content reference alone", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([legendRow("emoji-4", "fire_drill", "an incident rehearsal")]),
    );
    const plain = {
      ...source,
      priorMessages: [],
      newMessages: [message("s1", "Release is Thursday")],
    } satisfies MemoryExtractionSource;

    return Effect.gen(function* () {
      const withLegend = yield* withCustomEmojiLegend(plain, {
        organizationId: "org-1",
        refs: [{ id: "emoji-4", name: "fire_drill" }],
      });

      expect(withLegend.workspace.customEmoji).toEqual([
        { name: ":fire_drill:", meaning: "an incident rehearsal" },
      ]);
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });

  it.effect("resolves legend entries from custom emoji nodes in content documents", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        legendRow("emoji-5", "rollback", "revert the last deploy"),
        legendRow("emoji-6", "hot_take", "a strong opinion"),
      ]),
    );
    const plain = {
      ...source,
      priorMessages: [],
      newMessages: [message("s1", "Release is Thursday")],
    } satisfies MemoryExtractionSource;

    return Effect.gen(function* () {
      const withLegend = yield* withCustomEmojiLegend(plain, {
        documents: [
          {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "customEmoji", attrs: { id: "emoji-5", name: "rollback" } }],
              },
            ],
          },
          null,
        ],
        organizationId: "org-1",
        refs: [{ id: "emoji-6", name: "hot_take" }],
      });

      expect(withLegend.workspace.customEmoji).toEqual([
        { name: ":rollback:", meaning: "revert the last deploy" },
        { name: ":hot_take:", meaning: "a strong opinion" },
      ]);
    }).pipe(Effect.provide(prismaLayer(findMany)));
  });
});

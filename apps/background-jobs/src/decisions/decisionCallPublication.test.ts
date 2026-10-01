import type { PreparedDecisionConversation } from "@reintersect/decisions";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { createDecisionResourcesInTransaction } from "#decisions/decisionResources";

const reference = (parts: readonly unknown[]) => ({
  referenceId: "reintersect:call:call-1",
  kind: "resource",
  provider: "reintersect",
  objectKind: "call",
  callId: "call-1",
  transcriptVersion: 4,
  label: "Call recap",
  url: "https://app.reintersect.com/call",
  capturedAt: "2026-09-30T12:00:00.000Z",
  parts,
  coverage: "complete",
  unavailableReason: null,
});

const conversation = (parts: readonly unknown[]) =>
  ({
    conversation: {
      conversationId: "post-1",
      references: [reference(parts)],
    },
  }) as unknown as PreparedDecisionConversation;

const externalConversation = {
  conversation: {
    conversationId: "post-1",
    references: [
      {
        referenceId: "web:https://example.com/source",
        kind: "resource",
        provider: "web",
        objectKind: "page",
        label: "External source",
        url: "https://example.com/source",
        capturedAt: "2026-09-30T12:00:00.000Z",
        parts: [],
        coverage: "complete",
        unavailableReason: null,
      },
    ],
  },
} as unknown as PreparedDecisionConversation;

const document: JSONContent = { type: "doc", content: [] };

const database = (calls: readonly unknown[]) => {
  const db = {
    team: {
      findUniqueOrThrow: vi.fn(() => Effect.succeed({ orgId: "org-1" })),
    },
    call: {
      findMany: vi.fn(() => Effect.succeed(calls)),
    },
    connectorResource: {
      createMany: vi.fn(() => Effect.succeed({ count: 1 })),
      findMany: vi.fn(() =>
        Effect.succeed([{ id: "resource-1", externalRef: "reintersect:call:call-1" }]),
      ),
    },
    teamMessageBoardPostDecisionResource: {
      createMany: vi.fn(() => Effect.succeed({ count: 1 })),
    },
  };

  return { db, layer: Layer.succeed(PrismaService, db as never) };
};

const publish = (prepared: PreparedDecisionConversation) =>
  createDecisionResourcesInTransaction({
    decisionId: "decision-1",
    teamId: "team-1",
    conversation: prepared,
    document,
  });

describe("native call publication eligibility", () => {
  it.effect("rejects a stale transcript snapshot before persisting connector resources", () => {
    const { db, layer } = database([
      { id: "call-1", transcriptSegments: [{ transcriptVersion: 3 }] },
    ]);

    return Effect.gen(function* () {
      const result = yield* Effect.either(publish(conversation([{ partId: "segment-1" }])));

      expect(result).toMatchObject({
        _tag: "Left",
        left: { _tag: "DecisionCallUnavailableError", callId: "call-1" },
      });
      expect(db.call.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: {
            id: true,
            transcriptSegments: {
              where: { transcriptVersion: { in: [4] } },
              select: { transcriptVersion: true },
            },
          },
        }),
      );
      expect(db.connectorResource.createMany).not.toHaveBeenCalled();
      expect(db.teamMessageBoardPostDecisionResource.createMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("rejects a missing metadata-only call after rechecking its publication scope", () => {
    const { db, layer } = database([]);

    return Effect.gen(function* () {
      const result = yield* Effect.either(publish(conversation([])));

      expect(result).toMatchObject({
        _tag: "Left",
        left: { _tag: "DecisionCallUnavailableError", callId: "call-1" },
      });
      expect(db.call.findMany).toHaveBeenCalledWith({
        where: {
          id: { in: ["call-1"] },
          organizationId: "org-1",
          teamId: "team-1",
          postId: "post-1",
          status: "ended",
          recapDeletedAt: null,
        },
        select: {
          id: true,
          transcriptSegments: {
            where: { transcriptVersion: { in: [] } },
            select: { transcriptVersion: true },
          },
        },
      });
      expect(db.connectorResource.createMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("persists an eligible native call through the existing resource path", () => {
    const { db, layer } = database([
      { id: "call-1", transcriptSegments: [{ transcriptVersion: 4 }] },
    ]);

    return Effect.gen(function* () {
      expect(yield* publish(conversation([{ partId: "segment-1" }]))).toBe(1);
      expect(db.call.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: {
            id: true,
            transcriptSegments: {
              where: { transcriptVersion: { in: [4] } },
              select: { transcriptVersion: true },
            },
          },
        }),
      );
      expect(db.connectorResource.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            organizationId: "org-1",
            provider: "Reintersect",
            externalRef: "reintersect:call:call-1",
          }),
        ],
        skipDuplicates: true,
      });
      expect(db.teamMessageBoardPostDecisionResource.createMany).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(layer));
  });

  it.effect("does not add a call lookup to external resource publication", () => {
    const { db, layer } = database([]);

    return Effect.gen(function* () {
      expect(yield* publish(externalConversation)).toBe(1);
      expect(db.call.findMany).not.toHaveBeenCalled();
      expect(db.connectorResource.createMany).toHaveBeenCalledOnce();
    }).pipe(Effect.provide(layer));
  });
});

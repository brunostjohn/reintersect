import type { CircleProposalDraft } from "@reintersect/chat-import/grouping";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import {
  emptyProposalDraft,
  loadProposalDraft,
  saveProposalDraft,
} from "#chatImport/proposalDraft";

const IMPORT_ID = "chat-import-proposal-draft";

const testLayer = createAllDbsLayer({ seed: true });

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "oauth",
    },
  });
});

const fullDraft: CircleProposalDraft = {
  version: 1,
  request: 2,
  map: {
    channelIds: ["C1", "C2", "C3"],
    communities: [[0, 1], [2]],
    edges: [
      [0, 1, 0.82],
      [1, 2, 0.14],
    ],
    embeddingModel: "openai/text-embedding-3-small",
    resolution: 1.2,
  },
  naming: {
    circles: [
      {
        communityId: 0,
        name: "Incidents",
        emoji: "🚨",
        description: "Production incidents and follow ups",
        kind: "team",
        coherent: true,
      },
    ],
    review: { merges: [{ keep: 0, absorb: 1 }], renames: [{ communityId: 0, name: "Ops" }] },
    model: "anthropic/claude-sonnet-5",
    costUsd: 0.004,
  },
  escalation: {
    classifier: "llm",
    answers: [
      {
        sourceChannelId: "C3",
        circleKey: Option.some("community-0"),
        circleConfidence: 0.9,
        kind: "project",
        kindConfidence: 0.7,
        important: 0.5,
      },
      {
        sourceChannelId: "C2",
        circleKey: Option.none(),
        circleConfidence: 0.2,
        kind: "feed",
        kindConfidence: 0.6,
        important: 0.1,
      },
    ],
    costUsd: null,
  },
};

describe("proposal drafts", () => {
  it.effect("round-trips a full draft for the same request", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* saveProposalDraft({ importId: IMPORT_ID, draft: fullDraft });

      const loaded = yield* loadProposalDraft({ importId: IMPORT_ID, request: 2 });
      const stored = yield* db.chatImportPrivate.findUniqueOrThrow({
        where: { importId: IMPORT_ID },
      });

      expect(loaded).toEqual(Option.some(fullDraft));
      expect(stored.proposalDraftRequest).toBe(2);
      expect(stored.proposalRequestCount).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("overwrites the previous draft and keeps other private fields", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* db.chatImportPrivate.create({
        data: { importId: IMPORT_ID, sourceUserId: "U1", proposalRequestCount: 3 },
      });
      yield* saveProposalDraft({ importId: IMPORT_ID, draft: fullDraft });
      yield* saveProposalDraft({ importId: IMPORT_ID, draft: emptyProposalDraft(3) });

      const previous = yield* loadProposalDraft({ importId: IMPORT_ID, request: 2 });
      const current = yield* loadProposalDraft({ importId: IMPORT_ID, request: 3 });
      const stored = yield* db.chatImportPrivate.findUniqueOrThrow({
        where: { importId: IMPORT_ID },
      });

      expect(previous).toEqual(Option.none());
      expect(current).toEqual(Option.some({ version: 1, request: 3 }));
      expect(stored).toMatchObject({ sourceUserId: "U1", proposalRequestCount: 3 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("ignores a draft saved for another request", () =>
    Effect.gen(function* () {
      yield* seedImport;
      yield* saveProposalDraft({ importId: IMPORT_ID, draft: fullDraft });

      const loaded = yield* loadProposalDraft({ importId: IMPORT_ID, request: 3 });

      expect(loaded).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("returns none when nothing was saved", () =>
    Effect.gen(function* () {
      yield* seedImport;

      const loaded = yield* loadProposalDraft({ importId: IMPORT_ID, request: 0 });

      expect(loaded).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("returns none for a corrupt draft instead of failing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* db.chatImportPrivate.create({
        data: {
          importId: IMPORT_ID,
          proposalDraft: { version: 2, request: 1, map: { channelIds: "C1" } },
          proposalDraftRequest: 1,
        },
      });

      const loaded = yield* loadProposalDraft({ importId: IMPORT_ID, request: 1 });

      expect(loaded).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );
});

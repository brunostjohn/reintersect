import type { TranscriptPart } from "./types.ts";
import { Prisma } from "@reintersect/database/generatedClient";
import { describe, expect, it, vi } from "vitest";
import { multiExecutePart } from "#agentFixtures/index";
import { deterministicUlid } from "#ulid";
import {
  insertTranscriptRows,
  toPrismaSegmentCreate,
  transcriptMessageData,
} from "./prismaWrite.ts";
import { transcriptRows } from "./rows.ts";
import { storedItemDetail } from "./storedOutputs.ts";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const CONVERSATION_ID = "cmdofvr28000rslkayemretc1";

const SEEDED_AT = new Date(Date.UTC(2026, 0, 2));

const TIMING = {
  startedAt: Date.UTC(2026, 0, 1),
  finishedAt: Date.UTC(2026, 0, 1, 0, 0, 4),
  steps: [{ startedAt: Date.UTC(2026, 0, 1), finishedAt: Date.UTC(2026, 0, 1, 0, 0, 4) }],
};

const ANSWER_PARTS = parts(
  { type: "step-start", startedAt: TIMING.startedAt },
  { type: "text", state: "done", text: "Straight to the answer." },
);

const CHAIN_PARTS = parts(
  { type: "step-start", startedAt: TIMING.startedAt },
  { type: "reasoning", state: "done", text: "**Planning**" },
  { type: "tool-ReadFile", state: "input-available", toolCallId: "file", input: { path: "a.ts" } },
  { type: "text", state: "done", text: "Read it." },
);

const replyRows = (messageId: string, messageParts: readonly TranscriptPart[]) => {
  const parentId = `${messageId}event`;

  return transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: { id: parentId, sortPath: deterministicUlid(TIMING.startedAt, parentId) },
    message: { id: messageId, parts: messageParts, metadata: { timing: TIMING } },
    settled: true,
  });
};

const recordingClient = () => {
  const createMany = vi.fn(async (_model: string, _args: { data: unknown }) => ({ count: 0 }));
  const delegate = (model: string) => ({
    createMany: (args: { data: unknown }) => createMany(model, args),
  });
  const tx = {
    memberAgentConversationAssistantSegment: delegate("segment"),
    memberAgentConversationEvent: delegate("event"),
    memberAgentConversationAssistantItem: delegate("item"),
    memberAgentConversationAssistantItemDetail: delegate("detail"),
    memberAgentConversationAssistantItemOutput: delegate("output"),
  } as unknown as Prisma.TransactionClient;

  return { tx, createMany };
};

describe("transcriptMessageData", () => {
  it("keeps only the reply's metadata and finishes it at its recorded time", () => {
    const message = {
      id: "cmdofvr28000rslkayemretc8",
      parts: CHAIN_PARTS,
      metadata: { timing: TIMING },
    };
    const rows = replyRows(message.id, message.parts);

    expect(transcriptMessageData({ message, rows, seededAt: SEEDED_AT })).toStrictEqual({
      message: { id: message.id, role: "assistant", metadata: { timing: TIMING }, parts: [] },
      persistedSteps: rows.message.persistedSteps,
      persistedParts: rows.message.persistedParts,
      transcriptSummary: rows.message.transcriptSummary,
      schemaVersion: 2,
      completedAt: new Date(TIMING.finishedAt),
    });
  });

  it("finishes a reply without a recorded finish at the seed time", () => {
    const untimed = { id: "cmdofvr28000rslkayemretc8", parts: ANSWER_PARTS };
    const unfinished = {
      ...untimed,
      metadata: { timing: { startedAt: TIMING.startedAt, steps: [] } },
    };
    const rows = replyRows(untimed.id, untimed.parts);
    const untimedData = transcriptMessageData({ message: untimed, rows, seededAt: SEEDED_AT });
    const unfinishedData = transcriptMessageData({
      message: unfinished,
      rows,
      seededAt: SEEDED_AT,
    });

    expect(untimedData.message).toStrictEqual({ id: untimed.id, role: "assistant", parts: [] });
    expect(untimedData.completedAt).toStrictEqual(SEEDED_AT);
    expect(unfinishedData.completedAt).toStrictEqual(SEEDED_AT);
  });
});

describe("insertTranscriptRows", () => {
  it("writes every reply's segments, then their events, items, details and outputs", async () => {
    const { tx, createMany } = recordingClient();
    const answer = replyRows("cmdofvr28000rslkayemretc8", ANSWER_PARTS);
    const chain = replyRows("cmdofvr28000rslkayemretc9", CHAIN_PARTS);

    await insertTranscriptRows({ tx, rows: [answer, chain] });

    expect(createMany.mock.calls).toStrictEqual([
      ["segment", { data: [...answer.segments, ...chain.segments].map(toPrismaSegmentCreate) }],
      ["event", { data: [...answer.events, ...chain.events] }],
      ["item", { data: [...answer.items, ...chain.items] }],
      ["detail", { data: [...answer.details, ...chain.details] }],
      ["output", { data: [] }],
    ]);
    expect(createMany.mock.calls[0][1].data).toContainEqual(
      expect.objectContaining({ kind: "footer", part: Prisma.DbNull, summary: Prisma.DbNull }),
    );
  });

  it("stores a connector call's full output apart from its detail", async () => {
    const { tx, createMany } = recordingClient();
    const execute = multiExecutePart({ state: "output-available", spread: "single", ordinal: 1 });
    const rows = replyRows(
      "cmdofvr28000rslkayemretc8",
      parts({ type: "step-start", startedAt: TIMING.startedAt }, execute),
    );
    const stored = rows.details.map(storedItemDetail);

    await insertTranscriptRows({ tx, rows: [rows] });

    expect(createMany.mock.calls.slice(3)).toStrictEqual([
      ["detail", { data: stored.map(({ detail }) => detail) }],
      [
        "output",
        {
          data: [
            {
              itemId: "cmdofvr28000rslkayemretc8:1",
              conversationId: CONVERSATION_ID,
              output: (execute as { output: unknown }).output,
            },
          ],
        },
      ],
    ]);
    expect(stored[1]?.detail.part).toMatchObject({ output: { outputStored: true } });
  });
});

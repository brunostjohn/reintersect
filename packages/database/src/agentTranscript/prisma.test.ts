import type {
  TranscriptItemDetailRow,
  TranscriptItemOutputRow,
  TranscriptItemRow,
  TranscriptPart,
  TranscriptRows,
  TranscriptSegmentEventRow,
} from "./types.ts";
import { Prisma } from "@reintersect/database/generatedClient";
import { Either, Option } from "effect";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  ASSISTANT_VARIANTS,
  multiExecutePart,
  pendingChoiceMessage,
  pendingConnectMessage,
} from "#agentFixtures/index";
import { deterministicUlid } from "#ulid";
import {
  type AssistantTextMessageRow,
  AssistantTranscriptIncompleteError,
  type AssistantTranscriptMessageRow,
  assembleAssistantMessageRow,
  type assistantTextInclude,
  assistantTextParts,
  type assistantTranscriptInclude,
  toPrismaDetailUpdate,
  toPrismaItemUpdate,
  toPrismaOutputUpsert,
  toPrismaSegmentCreate,
  toPrismaSegmentUpdate,
} from "./prisma.ts";
import { transcriptRows } from "./rows.ts";
import { storedItemDetail } from "./storedOutputs.ts";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const CONVERSATION_ID = "cmdofvr28000rslkayemretc1";

const MESSAGE_ID = "cmdofvr28000rslkayemretc8";

const PARENT_ID = "cmdofvr28000rslkayemretc9";

const PARENT_EVENT = {
  id: PARENT_ID,
  sortPath: deterministicUlid(Date.UTC(2026, 0, 1), PARENT_ID),
};

const metadataOf = (message: unknown) => (message as { metadata?: unknown }).metadata;

const plain = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value));

const shellOf = (metadata: unknown) => ({
  id: MESSAGE_ID,
  role: "assistant" as const,
  ...(metadata === undefined ? {} : { metadata }),
  parts: [],
});

const rowsOf = (messageParts: readonly TranscriptPart[], metadata?: unknown) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message: { id: MESSAGE_ID, parts: messageParts, metadata },
    settled: true,
  });

const liveRowsOf = (messageParts: readonly TranscriptPart[], metadata?: unknown) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message: { id: MESSAGE_ID, parts: messageParts, metadata },
    settled: false,
  });

const loadedRow = (rows: TranscriptRows, metadata?: unknown) => {
  const stored = plain(rows);

  return {
    id: MESSAGE_ID,
    message: shellOf(metadata),
    segments: [...stored.segments].reverse(),
    items: stored.items
      .map((item) => ({
        ...item,
        detail: stored.details.find(({ itemId }) => itemId === item.id) ?? null,
      }))
      .reverse(),
  };
};

const REPEATED_CHANGE = {
  path: "src/index.ts",
  status: "modified",
  patch: "diff --git a/src/index.ts b/src/index.ts\n-old\n+new",
  binary: false,
  additions: 1,
  deletions: 1,
  beforeHash: "before",
  afterHash: "after",
};

const editFile = (toolCallId: string, changes: unknown[]) => ({
  type: "tool-EditFile",
  state: "output-available",
  toolCallId,
  output: { summary: "Edited files", changes },
});

const GOLDEN_LIKE = {
  empty: parts(),
  stepMarker: parts({ type: "step-start", startedAt: 1000 }),
  plainAnswer: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Straight to the answer." },
  ),
  stepSpans: parts(
    { type: "step-start" },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "step-start" },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
    { type: "text", state: "done", text: "Found it." },
    { type: "step-start" },
    { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "wb-1" },
  ),
  cumulativeDiffs: parts(
    editFile("edit-1", [REPEATED_CHANGE]),
    editFile("edit-2", [REPEATED_CHANGE]),
    editFile("edit-3", [REPEATED_CHANGE]),
  ),
  hiddenToolsAfterText: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Checking the build." },
    { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
    { type: "tool-ReadCommandOutput", state: "output-available", toolCallId: "read", output: {} },
    { type: "step-start", startedAt: 4000 },
    {
      type: "tool-ReadFile",
      state: "input-available",
      toolCallId: "file",
      input: { path: "src/index.ts" },
    },
  ),
  danglingStep: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Checked the build." },
    { type: "step-start", startedAt: 4000 },
    { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
  ),
  errorAfterChain: parts(
    { type: "reasoning", state: "done", text: "**Planning**" },
    {
      type: "data-agentError",
      id: "agent-error",
      data: { kind: "provider-usage-limit", phase: "failed", retryable: false },
    },
  ),
  outcomeAfterProgress: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    {
      type: "tool-ReportProgress",
      state: "output-available",
      toolCallId: "up-1",
      input: { update: "Linear has no Platform team." },
      output: { acknowledged: true },
    },
    { type: "text", state: "done", text: "Here is what I did." },
    {
      type: "tool-TaskComplete",
      state: "output-available",
      toolCallId: "done-1",
      input: { summary: "Filed three Linear issues." },
      output: { acknowledged: true },
    },
    { type: "source-url", sourceId: "source-1", url: "https://example.com" },
  ),
};

const CASES = [
  ...Object.entries(GOLDEN_LIKE).map(([name, messageParts]) => ({
    name,
    parts: messageParts,
    metadata: undefined,
  })),
  ...ASSISTANT_VARIANTS.map(({ name, message }) => ({
    name,
    parts: parts(...message.parts),
    metadata: metadataOf(message),
  })),
  {
    name: "pendingChoice",
    parts: parts(...pendingChoiceMessage().parts),
    metadata: metadataOf(pendingChoiceMessage()),
  },
  {
    name: "pendingConnect",
    parts: parts(...pendingConnectMessage().parts),
    metadata: metadataOf(pendingConnectMessage()),
  },
];

describe("assembleAssistantMessageRow", () => {
  it.each(CASES)("reassembles $name from its settled rows", ({ parts: messageParts, metadata }) => {
    const assembled = assembleAssistantMessageRow(
      loadedRow(rowsOf(messageParts, metadata), metadata),
    );

    expect(Either.getOrThrow(assembled)).toStrictEqual(
      plain({ ...shellOf(metadata), parts: messageParts }),
    );
  });

  it.each(CASES)("reassembles $name from its live rows", ({ parts: messageParts, metadata }) => {
    const assembled = assembleAssistantMessageRow(
      loadedRow(liveRowsOf(messageParts, metadata), metadata),
    );

    expect(Either.getOrThrow(assembled)).toStrictEqual(
      plain({ ...shellOf(metadata), parts: messageParts }),
    );
  });

  it("fails with the ids of every item whose detail is missing", () => {
    const loaded = loadedRow(rowsOf(GOLDEN_LIKE.stepSpans));
    const detached = {
      ...loaded,
      items: loaded.items.map((item) =>
        item.partIndex === 1 || item.partIndex === 6 ? { ...item, detail: null } : item,
      ),
    };
    const failure = Either.getOrThrow(Either.flip(assembleAssistantMessageRow(detached)));

    expect(failure).toBeInstanceOf(AssistantTranscriptIncompleteError);
    expect(failure).toMatchObject({
      _tag: "AssistantTranscriptIncompleteError",
      assistantMessageId: MESSAGE_ID,
      itemIds: [`${MESSAGE_ID}:6`, `${MESSAGE_ID}:1`],
    });
  });

  it("puts a stored tool output back and replays an old inline output whole", () => {
    const messageParts = parts(
      { type: "step-start", startedAt: 1000 },
      multiExecutePart({ state: "output-available", spread: "spread", ordinal: 1 }),
      { type: "text", state: "done", text: "Sent it everywhere." },
    );
    const inline = loadedRow(rowsOf(messageParts));
    const stored = {
      ...inline,
      items: inline.items.map((item) =>
        Option.match(Option.fromNullable(item.detail), {
          onNone: () => item,
          onSome: (detail) => {
            const split = storedItemDetail(detail);

            return {
              ...item,
              detail: split.detail,
              output: Option.getOrNull(Option.map(split.output, ({ output }) => ({ output }))),
            };
          },
        }),
      ),
    };
    const executeItem = stored.items.find(({ partIndex }) => partIndex === 1);

    expect(executeItem).toMatchObject({
      detail: { part: { output: { outputStored: true } } },
      output: { output: plain((messageParts[1] as { output: unknown }).output) },
    });
    expect(Either.getOrThrow(assembleAssistantMessageRow(inline))).toStrictEqual(
      plain({ ...shellOf(undefined), parts: messageParts }),
    );
    expect(Either.getOrThrow(assembleAssistantMessageRow(stored))).toStrictEqual(
      plain({ ...shellOf(undefined), parts: messageParts }),
    );
  });

  it("accepts a message loaded with the transcript include", () => {
    expectTypeOf<
      Prisma.MemberAgentConversationAssistantMessageGetPayload<{
        include: typeof assistantTranscriptInclude;
      }>
    >().toExtend<AssistantTranscriptMessageRow>();
  });
});

describe("assistantTextParts", () => {
  it("returns the reply's text parts in anchor order", () => {
    const messageParts = parts(...GOLDEN_LIKE.stepSpans, {
      type: "text",
      state: "done",
      text: "Done.",
    });
    const { segments } = plain(rowsOf(messageParts));

    expect(
      assistantTextParts({ segments: segments.filter(({ kind }) => kind === "text") }),
    ).toStrictEqual(plain([messageParts[4], messageParts[7]]));
  });

  it("skips segments that hold no text part", () => {
    const messageParts = GOLDEN_LIKE.outcomeAfterProgress;

    expect(assistantTextParts({ segments: plain(rowsOf(messageParts)).segments })).toStrictEqual(
      plain([messageParts[3]]),
    );
  });

  it("accepts a message loaded with the text include", () => {
    expectTypeOf<
      Prisma.MemberAgentConversationAssistantMessageGetPayload<{
        include: typeof assistantTextInclude;
      }>
    >().toExtend<AssistantTextMessageRow>();
  });
});

describe("prisma row adapters", () => {
  const rows = rowsOf(GOLDEN_LIKE.plainAnswer);
  const [chain, text, footer] = rows.segments;

  it("stores an absent segment part or summary as a database null", () => {
    expect(toPrismaSegmentCreate(chain)).toStrictEqual({ ...chain, part: Prisma.DbNull });
    expect(toPrismaSegmentCreate(text)).toStrictEqual({ ...text, summary: Prisma.DbNull });
    expect(toPrismaSegmentCreate(footer)).toStrictEqual({
      ...footer,
      part: Prisma.DbNull,
      summary: Prisma.DbNull,
    });
  });

  it("updates only the columns a re-fold can change", () => {
    const [item] = rows.items;
    const [detail] = rows.details;

    expect(toPrismaSegmentUpdate(chain)).toStrictEqual({
      kind: "chain",
      complete: true,
      firstStepIndex: 0,
      lastStepIndex: 0,
      part: Prisma.DbNull,
      summary: chain.summary,
    });
    expect(toPrismaSegmentUpdate(text)).toMatchObject({ part: text.part, summary: Prisma.DbNull });
    expect(toPrismaItemUpdate(item)).toStrictEqual({
      segmentId: item.segmentId,
      stepIndex: 0,
      type: "step-start",
      toolCallId: null,
      hidden: true,
      preview: item.preview,
    });
    expect(toPrismaDetailUpdate(detail)).toStrictEqual({ part: detail.part });
  });

  it("upserts a stored output by its item", () => {
    const row = {
      itemId: `${MESSAGE_ID}:1`,
      conversationId: CONVERSATION_ID,
      output: { ok: true },
    };

    expect(toPrismaOutputUpsert(row)).toStrictEqual({
      select: { itemId: true },
      where: { itemId: row.itemId },
      create: row,
      update: { output: row.output },
    });
  });

  it("writes item, detail, output and event rows to Prisma unchanged", () => {
    expectTypeOf<TranscriptItemRow>().toExtend<Prisma.MemberAgentConversationAssistantItemCreateManyInput>();
    expectTypeOf<TranscriptItemDetailRow>().toExtend<Prisma.MemberAgentConversationAssistantItemDetailCreateManyInput>();
    expectTypeOf<TranscriptItemOutputRow>().toExtend<Prisma.MemberAgentConversationAssistantItemOutputCreateManyInput>();
    expectTypeOf<TranscriptSegmentEventRow>().toExtend<Prisma.MemberAgentConversationEventCreateManyInput>();
  });
});

import type { TranscriptPart, TranscriptSegmentRow } from "@reintersect/database/agentTranscript";
import type { LivePart, PersistedTurn } from "./types";
import {
  foldAssistantTranscript,
  summarizeTranscript,
  transcriptChildId,
  transcriptChildSortPath,
  transcriptItemId,
  transcriptRows,
  transcriptSegmentKey,
} from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "vitest";
import { foldLiveTurn, isFurtherAlong, reuseItems, reuseRows, splitRawSteps } from "./liveFold";

const parts = (...values: unknown[]) => values as LivePart[];

const PARENT = { id: "turnevent", sortPath: "0001" };

const FULL = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Planning**" },
  { type: "text", state: "done", text: "Here is the plan." },
  { type: "step-start", startedAt: 4000 },
  {
    type: "tool-SearchConnectorTools",
    state: "output-available",
    toolCallId: "search-1",
    input: { queries: [{ use_case: "find a calendar" }] },
    output: {},
  },
  { type: "step-start", startedAt: 5000 },
  { type: "reasoning", state: "done", text: "**Checking**" },
  { type: "text", state: "streaming", text: "Done" },
);

const PERSISTED: PersistedTurn = {
  parentEvent: PARENT,
  persistedSteps: 1,
  persistedParts: 3,
  lastSegment: {
    anchor: 2,
    kind: "text",
    complete: true,
    firstStepIndex: 0,
    lastStepIndex: 0,
    summary: null,
  },
  chainCount: 1,
  fileChangeFingerprints: [],
};

const liveFold = (live: readonly LivePart[], persisted = PERSISTED) =>
  foldLiveTurn({
    conversationId: "conversation",
    messageId: "m1",
    persisted,
    firstPartIndex: persisted.persistedParts,
    parts: live,
    timing: undefined,
  });

const editFile = (toolCallId: string) => ({
  type: "tool-EditFile",
  state: "output-available",
  toolCallId,
  output: {
    summary: "Edited files",
    changes: [
      {
        path: "src/index.ts",
        status: "modified",
        patch: "@@ -1 +1 @@\n-old\n+new",
        afterHash: "a1",
      },
    ],
  },
});

const persistedThrough = (persistedParts: readonly LivePart[]): PersistedTurn => {
  const fold = foldAssistantTranscript(persistedParts as TranscriptPart[]);
  const { lastSegment, chainCount, fileChangeFingerprints } = summarizeTranscript({ fold });

  return {
    parentEvent: PARENT,
    persistedSteps: fold.stepCount,
    persistedParts: fold.partCount,
    lastSegment,
    chainCount,
    fileChangeFingerprints,
  };
};

describe("splitRawSteps", () => {
  it("maps a resumed stream onto absolute steps and part indexes from its cursors", () => {
    const raw = FULL.slice(3);
    const steps = splitRawSteps({
      parts: raw,
      anchors: [
        { rawIndex: 0, partIndex: 3, step: 1 },
        { rawIndex: 2, partIndex: 5, step: 2 },
      ],
    });

    expect(
      steps.map(({ step, partIndex, parts: stepParts }) => [step, partIndex, stepParts]),
    ).toStrictEqual([
      [1, 3, raw.slice(0, 2)],
      [2, 5, raw.slice(2)],
    ]);
  });

  it("counts from the start of the message when no cursor has arrived", () => {
    const steps = splitRawSteps({ parts: FULL, anchors: [] });

    expect(steps.map(({ step, partIndex }) => [step, partIndex])).toStrictEqual([
      [0, 0],
      [1, 3],
      [2, 5],
    ]);
  });

  it("files parts that precede a step marker under the step before it", () => {
    const raw = parts(
      { type: "text", state: "done", text: "Carrying on." },
      { type: "step-start" },
      { type: "text", state: "streaming", text: "Next" },
    );
    const steps = splitRawSteps({ parts: raw, anchors: [{ rawIndex: 0, partIndex: 7, step: 2 }] });

    expect(
      steps.map(({ step, partIndex, parts: stepParts }) => [step, partIndex, stepParts.length]),
    ).toStrictEqual([
      [1, 7, 1],
      [2, 8, 2],
    ]);
  });

  it("breaks a step where a cursor jumps and freezes every step a later step has passed", () => {
    const raw = parts(
      { type: "text", state: "done", text: "Earlier." },
      { type: "data-agentError", id: "agent-error", data: { phase: "retrying" } },
      { type: "step-start" },
      { type: "text", state: "streaming", text: "Next" },
    );
    const steps = splitRawSteps({
      parts: raw,
      anchors: [
        { rawIndex: 1, partIndex: 3, step: 1 },
        { rawIndex: 2, partIndex: 4, step: 1 },
      ],
    });

    expect(
      steps.map(({ step, partIndex, parts: stepParts, frozen }) => [
        step,
        partIndex,
        stepParts.length,
        frozen,
      ]),
    ).toStrictEqual([
      [0, 0, 1, true],
      [0, 3, 1, true],
      [1, 4, 2, false],
    ]);
  });

  it("returns nothing for an empty message", () => {
    expect(
      splitRawSteps({ parts: [], anchors: [{ rawIndex: 0, partIndex: 3, step: 1 }] }),
    ).toStrictEqual([]);
  });
});

describe("isFurtherAlong", () => {
  const text = (value: string) =>
    parts({ type: "step-start" }, { type: "text", state: "streaming", text: value });

  it("prefers more parts, then longer text, then more settled tools", () => {
    const call = parts(
      { type: "step-start" },
      { type: "tool-ReadFile", state: "input-available", toolCallId: "read" },
    );
    const settled = parts(
      { type: "step-start" },
      { type: "tool-ReadFile", state: "output-available", toolCallId: "read" },
    );

    expect(isFurtherAlong(text("Hello"), parts({ type: "step-start" }))).toBe(true);
    expect(isFurtherAlong(text("Hello"), text("Hel"))).toBe(true);
    expect(isFurtherAlong(text("Hel"), text("Hello"))).toBe(false);
    expect(isFurtherAlong(text("Hello"), text("Hello"))).toBe(false);
    expect(isFurtherAlong(settled, call)).toBe(true);
    expect(isFurtherAlong(call, settled)).toBe(false);
  });
});

describe("foldLiveTurn", () => {
  it("keys resumed live steps exactly as the full-message fold does", () => {
    const full = foldAssistantTranscript(FULL as TranscriptPart[]);
    const fold = liveFold(FULL.slice(3));
    const tail = full.segments.filter(({ anchor }) => anchor > 2);

    expect(fold.rows.map(({ key }) => key)).toStrictEqual(
      tail.map(({ anchor }) => transcriptSegmentKey("m1", anchor)),
    );
    expect(fold.rows.map(({ assistantSegment }) => assistantSegment)).toMatchObject(
      tail.map(({ anchor, kind, complete, firstStepIndex, lastStepIndex }) => ({
        anchor,
        kind,
        complete,
        firstStepIndex,
        lastStepIndex,
      })),
    );
    expect([...fold.items.values()].flat().map(({ key }) => key)).toStrictEqual(
      full.items
        .filter(({ hidden, partIndex }) => !hidden && partIndex >= 3)
        .map(({ partIndex }) => transcriptItemId("m1", partIndex)),
    );
  });

  it("mirrors the Zero child event row for each live segment", () => {
    const live = FULL.slice(3);
    const [chain, text] = liveFold(live).rows;
    const chainId = transcriptChildId({ parentId: PARENT.id, messageId: "m1", anchor: 3 });

    expect(chain).toMatchObject({
      id: chainId,
      parentId: PARENT.id,
      sortPath: transcriptChildSortPath({
        parentSortPath: PARENT.sortPath,
        messageId: "m1",
        anchor: 3,
      }),
      assistantSegmentId: chainId,
      key: "m1:3",
      live: true,
      assistantSegment: {
        id: chainId,
        conversationId: "conversation",
        assistantMessageId: "m1",
        kind: "chain",
        part: null,
        summary: { complete: true, itemCount: 2, chainOrdinal: 1, startedAt: 4000 },
      },
    });
    expect(text.assistantSegment.part).toBe(live[4]);
    expect(text.assistantSegment.summary).toBeNull();
  });

  it("hands back the live part object for every visible item, in order", () => {
    const live = FULL.slice(3);
    const items = liveFold(live).items.get(3) ?? [];

    expect(items.map(({ partIndex, part, hidden }) => [partIndex, part, hidden])).toStrictEqual([
      [4, live[1], false],
      [6, live[3], false],
    ]);
    expect(items[0]?.preview).toMatchObject({
      type: "tool-SearchConnectorTools",
      state: "output-available",
    });
  });

  it("patches a persisted open chain instead of emitting a row for it", () => {
    const persisted: PersistedTurn = {
      parentEvent: PARENT,
      persistedSteps: 1,
      persistedParts: 2,
      lastSegment: {
        anchor: 0,
        kind: "chain",
        complete: false,
        firstStepIndex: 0,
        lastStepIndex: 0,
        summary: { startedAt: 1000, chainOrdinal: 0 },
      },
      chainCount: 1,
      fileChangeFingerprints: [],
    };
    const fold = liveFold(
      parts(
        { type: "step-start", startedAt: 4000 },
        { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
        { type: "text", state: "streaming", text: "Found it." },
      ),
      persisted,
    );

    expect(fold.rows.map(({ key }) => key)).toStrictEqual(["m1:4"]);
    expect(fold.openChain).toStrictEqual({
      anchor: 0,
      patch: {
        complete: true,
        lastStepIndex: 1,
        added: { itemCount: 1, toolCalls: [], connectedSlugs: [], questionCount: 0 },
      },
    });
    expect(fold.items.get(0)?.map(({ partIndex }) => partIndex)).toStrictEqual([3]);
  });

  it("counts the subagents and web searches a harness step adds to the open chain", () => {
    const persisted: PersistedTurn = {
      ...PERSISTED,
      persistedParts: 2,
      lastSegment: {
        anchor: 0,
        kind: "chain",
        complete: false,
        firstStepIndex: 0,
        lastStepIndex: 0,
        summary: { startedAt: 1000, chainOrdinal: 0 },
      },
    };
    const harnessTool = (type: string, toolCallId: string, input: unknown) => ({
      type,
      toolCallId,
      state: "input-available",
      providerExecuted: true,
      input,
    });
    const live = parts(
      { type: "step-start", startedAt: 4000 },
      harnessTool("tool-Agent", "toolu_agent_1", { description: "Map the rows" }),
      harnessTool("tool-Task", "toolu_agent_2", { description: "Read the queue" }),
      harnessTool("tool-webSearch", "toolu_search_1", { query: "svelte runes" }),
    );
    const fold = liveFold(live, persisted);

    expect(fold.openChain?.patch.added).toStrictEqual({
      itemCount: 3,
      toolCalls: [],
      connectedSlugs: [],
      questionCount: 0,
      subagentCount: 2,
      webSearchCount: 1,
    });
  });

  it("leaves the harness counts out of a patch that added none", () => {
    const fold = liveFold(parts({ type: "step-start" }, { type: "reasoning", text: "**Next**" }), {
      ...PERSISTED,
      persistedParts: 2,
      lastSegment: {
        anchor: 0,
        kind: "chain",
        complete: false,
        firstStepIndex: 0,
        lastStepIndex: 0,
        summary: { chainOrdinal: 0 },
      },
    });

    expect(Object.keys(fold.openChain?.patch.added ?? {})).toStrictEqual([
      "itemCount",
      "toolCalls",
      "connectedSlugs",
      "questionCount",
    ]);
  });

  it("numbers new chains after the persisted open chain", () => {
    const persisted: PersistedTurn = {
      ...PERSISTED,
      persistedParts: 2,
      lastSegment: {
        anchor: 0,
        kind: "chain",
        complete: false,
        firstStepIndex: 0,
        lastStepIndex: 0,
        summary: { chainOrdinal: 2 },
      },
      chainCount: 3,
    };
    const fold = liveFold(
      parts(
        { type: "text", state: "done", text: "Done." },
        { type: "step-start" },
        { type: "reasoning", state: "streaming", text: "**Next**" },
      ),
      persisted,
    );

    expect(
      fold.rows.map(({ assistantSegment }) => assistantSegment.summary?.chainOrdinal),
    ).toStrictEqual([undefined, 3]);
  });

  it("hides a file change the persisted steps already showed, as the server fold does", () => {
    const full = parts(
      { type: "step-start" },
      editFile("edit-1"),
      { type: "text", state: "done", text: "Edited." },
      { type: "step-start" },
      editFile("edit-2"),
      { type: "text", state: "done", text: "Edited again." },
    );
    const server = foldAssistantTranscript(full as TranscriptPart[]);
    const fold = liveFold(full.slice(3), persistedThrough(full.slice(0, 3)));

    expect(server.items.find(({ partIndex }) => partIndex === 4)?.hidden).toBe(true);
    expect([...fold.items.values()].flat().map(({ key }) => key)).toStrictEqual(
      server.items
        .filter(({ hidden, partIndex }) => !hidden && partIndex >= 3)
        .map(({ partIndex }) => transcriptItemId("m1", partIndex)),
    );
  });

  it("opens a fresh span after a closer the live stream never saw", () => {
    const full = parts(
      ...FULL.slice(0, 3),
      { type: "data-agentError", id: "agent-error", data: { phase: "recovered" } },
      { type: "step-start", startedAt: 6000 },
      { type: "text", state: "streaming", text: "Recovered." },
    );
    const server = foldAssistantTranscript(full as TranscriptPart[]);
    const fold = foldLiveTurn({
      conversationId: "conversation",
      messageId: "m1",
      persisted: PERSISTED,
      firstPartIndex: 4,
      parts: full.slice(4),
      timing: undefined,
    });

    expect(fold.rows.map(({ key }) => key)).toStrictEqual(
      server.segments
        .filter(({ anchor }) => anchor > 3)
        .map(({ anchor }) => transcriptSegmentKey("m1", anchor)),
    );
    expect(fold.rows.map(({ assistantSegment }) => assistantSegment.firstStepIndex)).toStrictEqual(
      server.segments
        .filter(({ anchor }) => anchor > 3)
        .map(({ firstStepIndex }) => firstStepIndex),
    );
    expect(fold.openChain).toBeUndefined();
  });

  it("numbers new chains after every persisted chain when a closer was persisted last", () => {
    const full = transcriptRows({
      conversationId: "conversation",
      parentEvent: PARENT,
      message: { id: "m1", parts: FULL as TranscriptPart[] },
      settled: false,
    });
    const ordinalOf = ({ anchor, summary }: Pick<TranscriptSegmentRow, "anchor" | "summary">) => [
      anchor,
      summary?.chainOrdinal,
    ];
    const live = liveFold(FULL.slice(3)).rows.map(({ assistantSegment }) =>
      ordinalOf(assistantSegment),
    );

    expect(live).toStrictEqual([
      [3, 1],
      [7, undefined],
    ]);
    expect(live).toStrictEqual(
      full.segments.filter(({ anchor, kind }) => anchor > 2 && kind !== "footer").map(ordinalOf),
    );
  });
});

describe("reuseRows and reuseItems", () => {
  it("keeps unchanged rows and item lists by identity", () => {
    const live = FULL.slice(3);
    const first = liveFold(live);
    const second = liveFold(live);

    expect(reuseRows(first.rows, second.rows)).toBe(first.rows);
    expect(reuseItems(first.items, second.items)).toBe(first.items);
  });

  it("replaces only the rows and lists whose structure changed", () => {
    const live = FULL.slice(3, 7);
    const grown = FULL.slice(3);
    const first = liveFold(live);
    const second = liveFold(grown);
    const rows = reuseRows(first.rows, second.rows);
    const items = reuseItems(first.items, second.items);

    expect(rows).not.toBe(first.rows);
    expect(rows.map(({ key }) => key)).toStrictEqual(["m1:3", "m1:7"]);
    expect(rows[0]).not.toBe(first.rows[0]);
    expect(items.get(3)?.[0]).toBe(first.items.get(3)?.[0]);
  });
});

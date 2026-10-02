import { assistantMessage, stepStart, textPart } from "@reintersect/database/agentFixtures";
import { seededRandom } from "@reintersect/database/loadtestContent";
import { Array } from "effect";

const STEP_COUNT = 50;
const PROGRESS_EVERY_STEPS = 8;
const REPLY_DELAY_MS = 1500;
const STEP_GAP_MS = 200;
const WORK_DIR = "/reintersect/sandbox/repositories/reintersect";

const FILES = [
  "packages/zero-virtual-list/src/anchor.ts",
  "packages/zero-virtual-list/src/measure.ts",
  "packages/zero-virtual-list/src/heightCache.ts",
  "apps/dashboard/src/lib/components/agents/messages/messageSegments.ts",
  "apps/dashboard/src/lib/components/agents/parts/chainGroups.ts",
  "apps/dashboard/src/lib/components/agents/history/historyAnchor.ts",
];

const FUNCTIONS = ["measureAnchor", "measureRow", "segmentKeyFor", "expandChain", "cachedPitch"];

const CONTEXT_LINES = [
  "const anchor = measureAnchor(viewport);",
  "if (anchor === undefined) return;",
  "const offset = anchor.top - viewport.scrollTop;",
  'const rows = viewport.querySelectorAll("[data-row]");',
  "rows.forEach((row) => observer.observe(row));",
  "viewport.scrollTop = anchor.element.offsetTop - offset;",
  "const expanded = chain.parts.filter(({ open }) => open);",
  'scheduleMeasure({ index, reason: "expand" });',
  "const height = Math.ceil(entry.borderBoxSize[0]?.blockSize ?? 0);",
  "if (height === heights.get(index)) return;",
  "heights.set(index, height);",
  "return { index, height, anchored: true };",
];

const ADDED_LINES = [
  "await nextFrame();",
  "const key = row.dataset.segmentKey ?? String(index);",
  "const previous = heights.get(key);",
  "if (previous === undefined || row.offsetTop > anchor.top) return height;",
  'viewport.scrollBy({ top: height - previous, behavior: "instant" });',
  "heights.set(key, height);",
  "compensated.add(key);",
  "return { key, height, anchored: !compensated.has(key) };",
];

const REASONING_DETAIL = [
  "Expanding a chain grows its row after the virtualizer has measured it, so the anchor offset is computed against the collapsed height. I want to confirm that before touching anything else.",
  "The diff block mounts lazily, so the first measurement lands a frame early and the scroll position drifts by the height of the diff. That points at the order of measurement, not the math.",
  "Rows above the viewport need compensation, but rows below it should grow freely without moving the content the reader is looking at. The tests should tell me whether that holds everywhere.",
  "Heights are cached by index, so a chain that splits around a progress note shifts every later index and invalidates the cached pitch. Keying heights by segment would keep them stable.",
];

const PROGRESS_NOTES = [
  "The jump comes from measuring the chain before its diff mounts. Next I'll move that measurement after the expand settles.",
  "Measurement now waits a frame. I'm checking the other places that read the cached height before running the suite.",
  "The anchor tests pass. One more caller in the history list still reads the stale pitch, so I'm fixing that next.",
  "That caller is fixed. I'm adding coverage for a diff that expands above the viewport.",
  "The new tests are green. Running the wider agents suite to catch anything that relied on the old order.",
  "Everything passes so far. Tidying the last edit and doing a final search for leftovers.",
];

const SUMMARY_TITLES = [
  "Chain expansion keeps its place",
  "Anchor coverage for expanding chains",
  "Checks are green",
];

const SUMMARY_CLOSINGS = [
  "Nothing about collapsed chains changed visually. The history now holds still when a chain expands above or below the viewport, including when its diff blocks mount a frame late.",
  "The anchor suite now covers a diff expanding above the viewport, one expanding below it, and a chain that splits into two segments around a progress note. All three failed before the fix.",
  "The agents message tests, the virtual list tests and the Biome check all pass. The search for other readers of the old index-keyed cache came back empty, so nothing else depends on it.",
];

interface CommandSpec {
  command: string;
  banner: string;
  line: (seed: number) => string;
  summary: ReadonlyArray<string>;
}

const COMMANDS: ReadonlyArray<CommandSpec> = [
  {
    command: "pnpm --filter @reintersect/zero-virtual-list exec vitest run src/anchor.test.ts",
    banner: ` RUN  v3.2.4 ${WORK_DIR}/packages/zero-virtual-list`,
    line: (seed) =>
      ` ✓ src/anchor.test.ts > keeps the anchor when row ${seed} expands ${3 + (seed % 11)}ms`,
    summary: ["", " Test Files  1 passed (1)", "      Tests  64 passed (64)", "   Duration  2.41s"],
  },
  {
    command:
      "pnpm --filter @reintersect/dashboard exec vitest run src/lib/components/agents/messages",
    banner: ` RUN  v3.2.4 ${WORK_DIR}/apps/dashboard`,
    line: (seed) =>
      ` ✓ src/lib/components/agents/messages/messageSegments.test.ts > splits chain ${seed} at visible text ${2 + (seed % 7)}ms`,
    summary: [
      "",
      " Test Files  6 passed (6)",
      "      Tests  148 passed (148)",
      "   Duration  7.86s",
    ],
  },
  {
    command:
      'rg -n "heights\\.get|measureAnchor" packages/zero-virtual-list/src apps/dashboard/src',
    banner: `${FILES[0]}:12:export const measureAnchor = (viewport: HTMLElement) => {`,
    line: (seed) =>
      `${FILES[seed % FILES.length]}:${10 + ((seed * 7) % 180)}:  ${CONTEXT_LINES[seed % CONTEXT_LINES.length]}`,
    summary: [],
  },
];

interface StepWindow {
  startedAt: number;
  finishedAt: number;
}

interface ToolStepOptions {
  callId: string;
  seed: number;
  startedAt: number;
  finishedAt: number;
}

interface HunkOptions {
  seed: number;
  oldStart: number;
  newStart: number;
}

interface StepPartsOptions {
  turn: number;
  step: number;
  messageId: string;
  window: StepWindow;
}

interface CodingTurnOptions {
  turn: number;
  askedAt: number;
  messageId: string;
}

const pick = <Item>(items: ReadonlyArray<Item>, seed: number) => items[seed % items.length];

const hexHash = (value: number) =>
  (((value + 1) * 2_654_435_761) % 4_294_967_296).toString(16).padStart(8, "0");

const readFilePart = ({ callId, seed }: ToolStepOptions) => {
  const path = `${WORK_DIR}/${pick(FILES, seed)}`;
  const content = [
    'import { nextFrame } from "#frame";',
    "",
    `export const ${pick(FUNCTIONS, seed)} = (viewport: HTMLElement, index: number) => {`,
    ...Array.makeBy(16, (line) => `  ${pick(CONTEXT_LINES, seed + line)}`),
    "};",
  ].join("\n");

  return {
    type: "tool-ReadFile" as const,
    toolCallId: callId,
    state: "output-available" as const,
    input: { path },
    output: {
      path,
      content,
      hash: hexHash(seed),
      totalLines: content.split("\n").length,
      truncated: false,
    },
  };
};

const diffHunk = ({ seed, oldStart, newStart }: HunkOptions) => {
  const code = (offsets: ReadonlyArray<number>) =>
    offsets.map((offset) => `  ${pick(CONTEXT_LINES, seed + offset)}`);
  const before = code([0, 1, 2]);
  const removed = code([3, 4, 5, 6].slice(0, 1 + (seed % 4)));
  const added = Array.makeBy(2 + ((seed * 5) % 7), (line) => `  ${pick(ADDED_LINES, seed + line)}`);
  const after = code([7, 8]);

  return {
    removed,
    added,
    lines: [
      `@@ -${oldStart},${5 + removed.length} +${newStart},${5 + added.length} @@ export const ${pick(FUNCTIONS, seed)} = (viewport: HTMLElement) => {`,
      ...before.map((line) => ` ${line}`),
      ...removed.map((line) => `-${line}`),
      ...added.map((line) => `+${line}`),
      ...after.map((line) => ` ${line}`),
    ],
  };
};

const editFilePart = ({ callId, seed }: ToolStepOptions) => {
  const path = pick(FILES, seed);
  const oldStart = 18 + ((seed * 7) % 60);
  const first = diffHunk({ seed, oldStart, newStart: oldStart });
  const second = diffHunk({
    seed: seed + 5,
    oldStart: oldStart + 40,
    newStart: oldStart + 40 + first.added.length - first.removed.length,
  });
  const hunks = seed % 2 === 0 ? [first] : [first, second];
  const additions = hunks.reduce((sum, { added }) => sum + added.length, 0);
  const deletions = hunks.reduce((sum, { removed }) => sum + removed.length, 0);
  const beforeHash = hexHash(seed + 1000);
  const afterHash = hexHash(seed + 2000);
  const patch = [
    `diff --git a/${path} b/${path}`,
    `index ${beforeHash}..${afterHash} 100644`,
    `--- a/${path}`,
    `+++ b/${path}`,
    ...hunks.flatMap(({ lines }) => lines),
  ].join("\n");

  return {
    type: "tool-EditFile" as const,
    toolCallId: callId,
    state: "output-available" as const,
    input: {
      path: `${WORK_DIR}/${path}`,
      edits: hunks.map(({ removed, added }) => ({
        oldText: removed.join("\n"),
        newText: added.join("\n"),
      })),
      expectedHash: hexHash(seed),
    },
    output: {
      operation: "edit",
      summary: `+${additions} -${deletions}`,
      changes: [
        {
          path,
          status: "modified",
          patch,
          binary: false,
          additions,
          deletions,
          beforeHash,
          afterHash,
        },
      ],
    },
  };
};

const runCommandPart = ({ callId, seed, startedAt, finishedAt }: ToolStepOptions) => {
  const { command, banner, line, summary } = pick(COMMANDS, seed);
  const head = [banner, ...Array.makeBy(11, (offset) => line(seed + offset))];
  const tail = [...Array.makeBy(5, (offset) => line(seed + 40 + offset)), ...summary];
  const omittedLines = 24 + ((seed * 13) % 90);
  const omittedBytes = omittedLines * 84;

  return {
    type: "tool-RunCommand" as const,
    toolCallId: callId,
    state: "output-available" as const,
    input: { command, cwd: WORK_DIR },
    output: {
      commandId: `${callId}cmd`,
      command,
      cwd: WORK_DIR,
      status: "completed",
      startedAt: new Date(startedAt).toISOString(),
      finishedAt: new Date(finishedAt).toISOString(),
      exitCode: 0,
      totalBytes: head.join("\n").length + tail.join("\n").length + omittedBytes,
      totalLines: head.length + tail.length + omittedLines,
      head: head.join("\n"),
      tail: tail.join("\n"),
      omittedBytes,
      omittedLines,
      modelOutputTruncated: true,
    },
  };
};

const TOOL_STEPS = [
  {
    build: readFilePart,
    headings: [
      "Reading how rows are measured",
      "Checking the anchor bookkeeping",
      "Looking at where chains split",
      "Tracing the expand handler",
    ],
  },
  {
    build: editFilePart,
    headings: [
      "Measuring after the expand settles",
      "Keeping the anchor offset stable",
      "Keying heights by segment",
      "Compensating rows above the fold",
    ],
  },
  {
    build: runCommandPart,
    headings: [
      "Running the anchor tests",
      "Checking the chain suite",
      "Searching for other readers",
      "Confirming nothing regressed",
    ],
  },
] as const;

const summaryMarkdown = (turn: number) =>
  [
    `## ${pick(SUMMARY_TITLES, turn)}`,
    "Expanding a chain used to move the history because the virtualizer measured the row before the chain's diff blocks mounted. The anchor offset was computed against the collapsed height, so the first frame after an expand pushed everything below the fold down by the height of the diff and the reader lost their place.",
    "What changed:",
    [
      "- Row measurement waits for the next animation frame after an expand, so the recorded height includes every mounted diff and terminal block.",
      "- Rows above the viewport compensate the scroll offset by the measured delta. Rows below it grow freely, which keeps the visible content still.",
      "- The height cache is keyed by segment rather than by index, so a chain that splits around a progress note no longer shifts every later row.",
    ].join("\n"),
    [
      "```ts",
      "export const measureAfterExpand = async ({ viewport, row, anchor }: MeasureOptions) => {",
      "  await nextFrame();",
      "",
      "  const key = row.dataset.segmentKey ?? String(row.dataset.index);",
      "  const height = Math.ceil(row.getBoundingClientRect().height);",
      "  const previous = heights.get(key);",
      "",
      "  heights.set(key, height);",
      "  if (previous === undefined || row.offsetTop > anchor.top) return height;",
      "",
      '  viewport.scrollBy({ top: height - previous, behavior: "instant" });',
      "  return height;",
      "};",
      "```",
    ].join("\n"),
    pick(SUMMARY_CLOSINGS, turn),
  ].join("\n\n");

const stepParts = ({ turn, step, messageId, window }: StepPartsOptions) => {
  const seed = turn * STEP_COUNT + Math.floor(step / TOOL_STEPS.length);
  const { build, headings } = pick(TOOL_STEPS, step);
  const reasoningFinishedAt =
    window.startedAt + Math.round((window.finishedAt - window.startedAt) * 0.35);
  const progress =
    step > 0 && step % PROGRESS_EVERY_STEPS === 0
      ? [textPart(pick(PROGRESS_NOTES, turn + step / PROGRESS_EVERY_STEPS - 1))]
      : [];

  return [
    stepStart(window.startedAt),
    {
      type: "reasoning" as const,
      state: "done" as const,
      text: `**${pick(headings, seed)}**\n\n${pick(REASONING_DETAIL, step)}`,
      startedAt: window.startedAt,
      finishedAt: reasoningFinishedAt,
    },
    ...progress,
    build({
      callId: `${messageId}call${String(step).padStart(2, "0")}`,
      seed,
      startedAt: reasoningFinishedAt,
      finishedAt: window.finishedAt,
    }),
  ];
};

export const codingTurn = ({ turn, askedAt, messageId }: CodingTurnOptions) => {
  const durations = Array.makeBy(
    STEP_COUNT,
    (step) => 2000 + Math.round(seededRandom(turn * STEP_COUNT + step + 1) * 6000),
  );
  const startTimes = Array.scan(
    durations,
    askedAt + REPLY_DELAY_MS,
    (startedAt, duration) => startedAt + duration + STEP_GAP_MS,
  );
  const windows = Array.zipWith(startTimes, durations, (startedAt, duration) => ({
    startedAt,
    finishedAt: startedAt + duration,
  }));
  const { startedAt: repliedAt } = Array.headNonEmpty(windows);
  const { finishedAt } = Array.lastNonEmpty(windows);

  return {
    askedAt,
    repliedAt,
    finishedAt,
    message: assistantMessage({
      id: messageId,
      parts: [
        ...windows.flatMap((window, step) => stepParts({ turn, step, messageId, window })),
        textPart(summaryMarkdown(turn)),
      ],
      timing: { startedAt: repliedAt, finishedAt, steps: windows },
    }),
  };
};

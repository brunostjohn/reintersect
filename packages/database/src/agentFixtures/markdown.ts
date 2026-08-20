import { picsumImageUrl, seededRandom } from "@reintersect/database/loadtestContent";
import { BRUNO_MEMBER_ID, FRENS_TEAM_ID, testPostId } from "@reintersect/database/seedIds";

export const SHIKI_LANGUAGES = ["ts", "python", "rust", "sql", "bash", "json", "diff"] as const;

export type ShikiLanguage = (typeof SHIKI_LANGUAGES)[number];

const SOURCE_BY_LANGUAGE: Record<ShikiLanguage, (line: number) => string> = {
  ts: (line) => `const agentRow${line} = await measureRow({ index: ${line}, anchor: "end" });`,
  python: (line) => `agent_row_${line} = measure_row(index=${line}, anchor="end")`,
  rust: (line) => `let agent_row_${line} = measure_row(${line}, Anchor::End)?;`,
  sql: (line) => `select id, sort_path from event where conversation_id = $1 offset ${line};`,
  bash: (line) => `pnpm stack exec -- bun scripts/measure.ts --offset ${line}`,
  json: (line) => `  "row${line}": { "height": ${120 + line * 37}, "anchored": true },`,
  diff: (line) => (line % 2 === 0 ? `+  anchored: true, // row ${line}` : "-  anchored: false,"),
};

interface ShikiBlockOptions {
  language: ShikiLanguage;
  index: number;
  lines: number;
}

export const shikiBlock = ({ language, index, lines }: ShikiBlockOptions) => {
  const source = Array.from({ length: lines }, (_unused, line) =>
    SOURCE_BY_LANGUAGE[language](index + line),
  ).join("\n");

  return `\`\`\`${language}\n${source}\n\`\`\``;
};

export const everyShikiBlock = (index: number) =>
  SHIKI_LANGUAGES.map((language) => shikiBlock({ language, index, lines: 6 })).join("\n\n");

export const unterminatedFence = () =>
  "```ts\nconst partial = {\n  stillStreaming: true,\n  closingFenceMissing:";

export const LONG_TOKEN = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9${"0123456789abcdef".repeat(14)}`;

export const LONG_URL = `https://app.reintersect.dev/circles/frens/conversation/${LONG_TOKEN}?tab=activity&highlight=true`;

export const longTokenParagraph = () =>
  `The signed handle is \`${LONG_TOKEN}\` and it resolves through ${LONG_URL} — neither may push the column wider than its container.`;

const SENTENCES = [
  "Reintersect streams tokens straight into a virtualized row, so the measured pitch has to survive re-entrant growth.",
  "Every paragraph here wraps across several lines on a narrow viewport and only two or three on a wide one.",
  "The anchor logic compensates inserts above the fold, which is exactly the case this prose is sized to provoke.",
  "Nothing below depends on the exact wording, only on the wrapped height staying stable between renders.",
];

interface ProseOptions {
  paragraphs: number;
  seed: number;
}

export const prose = ({ paragraphs, seed }: ProseOptions) =>
  Array.from({ length: paragraphs }, (_unused, paragraph) => {
    const repeats = 1 + Math.floor(seededRandom(seed + paragraph) * 3);

    return Array.from(
      { length: repeats },
      (_unused2, sentence) => SENTENCES[(seed + paragraph + sentence) % SENTENCES.length],
    ).join(" ");
  }).join("\n\n");

export const heading = (index: number) => `## Answer for turn ${index}`;

export const wideTable = (rows: number) =>
  [
    "| row | pitch | anchored | source | note |",
    "| --- | ----: | :------: | ------ | ---- |",
    ...Array.from(
      { length: rows },
      (_unused, row) =>
        `| ${row} | ${120 + row * 37}px | ${row % 3 === 0 ? "yes" : "no"} | \`measureRow\` | wraps when the viewport narrows |`,
    ),
  ].join("\n");

const range = (length: number) => [...Array(length).keys()];

export const nestedList = (depth: number) =>
  range(depth)
    .map((level) => {
      const indent = "  ".repeat(level);
      const marker = level % 2 === 0 ? "-" : `${level + 1}.`;

      return `${indent}${marker} Level ${level} — ordered and unordered alternate so both list themes render.`;
    })
    .join("\n");

export const nestedQuote = (depth: number) =>
  range(depth)
    .map((level) => `${"> ".repeat(level + 1)}Quote depth ${level + 1}.`)
    .join("\n");

export const taskList = () =>
  ["- [x] Measure the parked viewport", "- [ ] Re-run the gate", "- [ ] Record the residual"].join(
    "\n",
  );

export const katexBlock = () =>
  "$$\n\\operatorname{pitch}(n) = \\sum_{i=0}^{n} \\frac{h_i}{1 + e^{-\\gamma i}}\n$$";

export const katexInline = () =>
  "The estimate holds while $\\lvert h_i - \\hat{h} \\rvert < \\epsilon$ for every measured row.";

export const mermaidFlowchart = () =>
  [
    "```mermaid",
    "flowchart TD",
    "  A[Prompt submitted] --> B{Model reachable?}",
    "  B -- yes --> C[Stream tokens]",
    "  B -- no --> D[Write agentError part]",
    "  C --> E[Persist assistant message]",
    "  D --> E",
    "```",
  ].join("\n");

export const mermaidSequence = () =>
  [
    "```mermaid",
    "sequenceDiagram",
    "  participant Dashboard",
    "  participant Backend",
    "  participant Worker",
    "  Dashboard->>Backend: POST /chat",
    "  Backend->>Worker: schedule run-generation",
    "  Worker-->>Dashboard: resumable SSE",
    "```",
  ].join("\n");

export const markdownImage = (index: number) =>
  `![Load-test frame ${index}](${picsumImageUrl(index)})`;

export const inlineMentions = () =>
  [
    `Looping in <Mention type="person" id="${BRUNO_MEMBER_ID}" label="Bruno St John" /> from`,
    `<Mention type="circle" id="${FRENS_TEAM_ID}" label="Frens" /> about`,
    `<Mention type="conversation" id="${testPostId(3)}" label="Seeded frens post 3" />.`,
  ].join(" ");

export const inlineFormatting = () =>
  "Mixing **bold**, _italic_, `inline code`, ~~strikethrough~~ and a [real link](https://reintersect.dev) inside one wrapped paragraph.";

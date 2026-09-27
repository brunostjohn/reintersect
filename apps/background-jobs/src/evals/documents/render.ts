import type { DocumentsComparison } from "#evals/documents/compare";
import { Array, Option } from "effect";

const percent = (value: number | null) => (value === null ? "-" : `${(value * 100).toFixed(0)}%`);

const usd = (value: number | null) => (value === null ? "-" : `$${value.toFixed(3)}`);

const tokens = (value: number | null) => (value === null ? "-" : value.toFixed(0));

const acceptance = (value: boolean | null) =>
  Option.match(Option.fromNullable(value), {
    onNone: () => "unjudged",
    onSome: (accepted) => (accepted ? "yes" : "no"),
  });

export const renderDocumentsComparison = (comparison: DocumentsComparison) => {
  const header = [
    "model",
    "reasoning",
    "ok",
    "inval",
    "fail",
    "cover",
    "short",
    "support",
    "useful",
    "length",
    "traps",
    "style",
    "in tok",
    "out tok",
    "$/1k run",
    "$/1k prov",
    "$/1k prod",
    "p95 ms",
    "accept",
  ];
  const lines = Array.map(comparison.rows, (row) => [
    row.model,
    row.reasoning ?? "default",
    `${row.completed}/${row.fixtures}`,
    String(row.invalid),
    String(row.failed),
    percent(row.quality?.coverage ?? null),
    percent(row.quality?.shortCoverage ?? null),
    percent(row.quality?.support ?? null),
    percent(row.quality?.shortUseful ?? null),
    percent(row.lengthPass),
    `${row.deterministicTrapHits}/${row.quality?.judgedTrapClaims ?? "-"}`,
    String(row.styleFixtures),
    tokens(row.meanInputTokens),
    tokens(row.meanOutputTokens),
    usd(row.catalogUsdPer1000),
    usd(row.providerUsdPer1000),
    usd(row.productionUsdPer1000),
    tokens(row.latency.p95Ms),
    acceptance(row.acceptable),
  ]);
  const widths = Array.map(header, (cell, column) =>
    Math.max(cell.length, ...Array.map(lines, (line) => line[column]?.length ?? 0)),
  );
  const render = (cells: ReadonlyArray<string>) =>
    Array.join(
      Array.map(cells, (cell, column) => cell.padEnd(widths[column] ?? 0)),
      "  ",
    );

  return Array.join(
    [
      render(header),
      ...Array.map(lines, render),
      "",
      `comparable: ${comparison.comparable ? "yes" : "no (corpus, prompt or judge differ)"}`,
      `cheapest acceptable: ${comparison.cheapestAcceptable ?? "none"}`,
    ],
    "\n",
  );
};

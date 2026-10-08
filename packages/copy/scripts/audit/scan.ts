import type { FileScan, MarkupScan, ScriptSegment, SourceFile } from "#audit/types";
import { type AST, parse } from "svelte/compiler";
import { walkMarkup } from "#audit/markup";
import { isLocated, lineStartsOf } from "#audit/positions";
import { referencesOf } from "#audit/references";
import { walkScript } from "#audit/script";
import { applySuppressions, directivesOf } from "#audit/suppression";

const EMPTY_MARKUP: MarkupScan = { findings: [], segments: [], suppressed: [] };

const scriptSegment = (
  script: AST.Script | null | undefined,
  source: string,
): ReadonlyArray<ScriptSegment> =>
  script === null || script === undefined || !isLocated(script.content)
    ? []
    : [
        {
          start: script.content.start,
          text: source.slice(script.content.start, script.content.end),
          kind: "statements",
        },
      ];

const componentScan = ({ file, source }: SourceFile) => {
  const root = parse(source, { modern: true, filename: file });
  const markup = walkMarkup(root.fragment, source);
  const segments = [
    ...scriptSegment(root.module, source),
    ...scriptSegment(root.instance, source),
    ...markup.segments,
  ];

  return { ...markup, findings: [...markup.findings, ...walkScript(segments)] };
};

const moduleScan = ({ file, source }: SourceFile): MarkupScan => ({
  ...EMPTY_MARKUP,
  findings: walkScript([{ start: 0, text: source, kind: "statements" }], file.endsWith(".tsx")),
});

export const scanSource = (input: SourceFile): FileScan => {
  const lineStarts = lineStartsOf(input.source);
  const scan = input.file.endsWith(".svelte") ? componentScan(input) : moduleScan(input);

  return {
    findings: applySuppressions({
      file: input.file,
      lineStarts,
      raw: scan.findings,
      directives: directivesOf(input.source, lineStarts),
      ranges: scan.suppressed,
    }),
    references: referencesOf(input.source),
  };
};

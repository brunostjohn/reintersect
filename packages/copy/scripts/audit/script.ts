import type { RawFinding, ScriptSegment } from "#audit/types";
import { Array, Option } from "effect";
import ts from "typescript";
import { displayText, isStringNode, judge, type StringNode } from "#audit/classify";
import { collapseWhitespace, hasLetter } from "#audit/text";

interface PlacedSegment {
  readonly segment: ScriptSegment;
  readonly synthetic: number;
}

interface Placement {
  readonly text: string;
  readonly placed: ReadonlyArray<PlacedSegment>;
}

const wrap = (segment: ScriptSegment) =>
  segment.kind === "expression" ? ["(", "\n);\n"] : ["", "\n;\n"];

const place = (segments: ReadonlyArray<ScriptSegment>) =>
  segments.reduce<Placement>(
    (built, segment) => {
      const [open, close] = wrap(segment);
      const synthetic = built.text.length + open.length;

      return {
        text: built.text + open + segment.text + close,
        placed: [...built.placed, { segment, synthetic }],
      };
    },
    { text: "", placed: [] },
  );

const owningSegment = (placed: ReadonlyArray<PlacedSegment>, position: number) =>
  Option.getOrElse(
    Array.findLast(placed, (entry) => entry.synthetic <= position),
    () => placed[0],
  );

const isPruned = (node: ts.Node) =>
  ts.isTypeNode(node) ||
  ts.isImportDeclaration(node) ||
  ts.isExportDeclaration(node) ||
  ts.isInterfaceDeclaration(node) ||
  ts.isTypeAliasDeclaration(node) ||
  ts.isRegularExpressionLiteral(node);

export const walkScript = (segments: ReadonlyArray<ScriptSegment>, jsx = false) => {
  const { text, placed } = place(segments);
  const sourceFile = ts.createSourceFile(
    jsx ? "audit.tsx" : "audit.ts",
    text,
    ts.ScriptTarget.Latest,
    true,
    jsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const findings: RawFinding[] = [];

  const record = (node: StringNode) => {
    const position = node.getStart(sourceFile);
    const { segment, synthetic } = owningSegment(placed, position);
    const verdict = judge(node, segment.root);

    if (verdict === undefined) return;

    findings.push({
      offset: segment.start + position - synthetic,
      text: displayText(node),
      category: verdict.category,
      context: verdict.context,
    });
  };

  const visit = (node: ts.Node): void => {
    if (isPruned(node)) return;
    if (ts.isJsxText(node)) {
      const raw = node.getText(sourceFile);
      const value = collapseWhitespace(raw);
      if (hasLetter(value)) {
        const position = node.getStart(sourceFile) + raw.length - raw.trimStart().length;
        const { segment, synthetic } = owningSegment(placed, position);
        const element = ts.isJsxElement(node.parent)
          ? node.parent.openingElement.tagName.getText(sourceFile)
          : "fragment";
        findings.push({
          offset: segment.start + position - synthetic,
          text: value,
          category: "text",
          context: `<${element}>`,
        });
      }
      return;
    }
    if (!isStringNode(node)) {
      ts.forEachChild(node, visit);
      return;
    }

    record(node);
  };

  visit(sourceFile);

  return findings;
};

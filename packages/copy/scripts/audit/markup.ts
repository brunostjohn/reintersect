import type { AST } from "svelte/compiler";
import type { RawFinding, RootContext, ScriptSegment, SuppressedRange } from "#audit/types";
import { isLocated } from "#audit/positions";
import { directiveReason } from "#audit/suppression";
import { collapseWhitespace, hasLetter, isTechnical, PLACEHOLDER } from "#audit/text";
import { COPY_ATTRIBUTES, isSkippedAttribute } from "#audit/vocabulary";

interface Scope {
  readonly element: string;
  readonly inSvg: boolean;
}

interface Collector {
  readonly source: string;
  readonly findings: Array<RawFinding>;
  readonly segments: Array<ScriptSegment>;
  readonly suppressed: Array<SuppressedRange>;
}

type FragmentNode = AST.Fragment["nodes"][number];

type AttributeNode = AST.BaseElement["attributes"][number];

const SILENT_ELEMENTS: ReadonlySet<string> = new Set(["style", "script"]);

const addSegment = (collector: Collector, node: object | null | undefined, root?: RootContext) => {
  if (node === null || node === undefined || !isLocated(node)) return;

  collector.segments.push({
    start: node.start,
    text: collector.source.slice(node.start, node.end),
    kind: "expression",
    root,
  });
};

const addDeclaration = (collector: Collector, declaration: object) => {
  if (!isLocated(declaration)) return;

  collector.segments.push({
    start: declaration.start,
    text: collector.source.slice(declaration.start, declaration.end),
    kind: "statements",
  });
};

const addText = (collector: Collector, text: AST.Text, scope: Scope) => {
  if (SILENT_ELEMENTS.has(scope.element) || !hasLetter(text.data)) return;

  const inSvgTitle = scope.inSvg && scope.element === "title";

  collector.findings.push({
    offset: text.start + text.raw.length - text.raw.trimStart().length,
    text: collapseWhitespace(text.data),
    category: inSvgTitle ? "attribute" : "text",
    context: inSvgTitle ? "<title> in <svg>" : `<${scope.element}>`,
  });
};

const addStaticAttribute = (
  collector: Collector,
  attribute: AST.Attribute,
  parts: ReadonlyArray<AST.Text | AST.ExpressionTag>,
) => {
  const text = parts
    .map((part) =>
      part.type === "Text" ? part.data : collector.source.slice(part.start, part.end),
    )
    .join("");
  const analysis = parts.map((part) => (part.type === "Text" ? part.data : PLACEHOLDER)).join("");

  if (!hasLetter(analysis) || isTechnical(analysis)) return;

  collector.findings.push({
    offset: parts[0]?.start ?? attribute.start,
    text: collapseWhitespace(text),
    category: "attribute",
    context: `${attribute.name}=""`,
  });
};

const walkAttribute = (collector: Collector, attribute: AttributeNode, element: string) => {
  if (attribute.type === "SpreadAttribute" || attribute.type === "AttachTag") {
    return addSegment(collector, attribute.expression);
  }
  if (
    attribute.type === "OnDirective" ||
    attribute.type === "UseDirective" ||
    attribute.type === "TransitionDirective" ||
    attribute.type === "AnimateDirective"
  ) {
    return addSegment(collector, attribute.expression);
  }
  if (attribute.type !== "Attribute" || attribute.value === true) return;
  if (isSkippedAttribute(attribute.name)) return;

  const copy = COPY_ATTRIBUTES.has(attribute.name);
  const root: RootContext | undefined = copy
    ? { kind: "attribute", name: `${attribute.name} on <${element}>` }
    : undefined;

  if (!Array.isArray(attribute.value))
    return addSegment(collector, attribute.value.expression, root);
  if (copy) addStaticAttribute(collector, attribute, attribute.value);

  for (const part of attribute.value) {
    if (part.type === "ExpressionTag") addSegment(collector, part.expression, root);
  }
};

const walkElement = (collector: Collector, element: AST.ElementLike, scope: Scope) => {
  for (const attribute of element.attributes) walkAttribute(collector, attribute, element.name);

  if (element.type === "SvelteElement") addSegment(collector, element.tag);
  if (element.type === "SvelteComponent") addSegment(collector, element.expression);

  walkFragment(collector, element.fragment, {
    element: element.name,
    inSvg: scope.inSvg || element.name === "svg",
  });
};

const walkNode = (collector: Collector, node: FragmentNode, scope: Scope) => {
  switch (node.type) {
    case "Text":
      return addText(collector, node, scope);
    case "Comment":
    case "DebugTag":
      return;
    case "ExpressionTag":
    case "HtmlTag":
      return addSegment(collector, node.expression, { kind: "text", element: scope.element });
    case "RenderTag":
    case "AttachTag":
      return addSegment(collector, node.expression);
    case "ConstTag":
    case "DeclarationTag":
      return addDeclaration(collector, node.declaration);
    case "IfBlock":
      addSegment(collector, node.test);
      walkFragment(collector, node.consequent, scope);
      return walkFragment(collector, node.alternate, scope);
    case "EachBlock":
      addSegment(collector, node.expression);
      walkFragment(collector, node.body, scope);
      return walkFragment(collector, node.fallback, scope);
    case "AwaitBlock":
      addSegment(collector, node.expression);
      walkFragment(collector, node.pending, scope);
      walkFragment(collector, node.then, scope);
      return walkFragment(collector, node.catch, scope);
    case "KeyBlock":
      addSegment(collector, node.expression);
      return walkFragment(collector, node.fragment, scope);
    case "SnippetBlock":
      return walkFragment(collector, node.body, scope);
    default:
      return walkElement(collector, node, scope);
  }
};

const precedingReason = (nodes: ReadonlyArray<FragmentNode>, index: number): string | undefined => {
  const previous = nodes[index - 1];

  if (previous === undefined) return undefined;
  if (previous.type === "Text" && previous.data.trim() === "") {
    return precedingReason(nodes, index - 1);
  }

  return previous.type === "Comment" ? directiveReason(previous.data) : undefined;
};

const walkFragment = (
  collector: Collector,
  fragment: AST.Fragment | null | undefined,
  scope: Scope,
) => {
  for (const [index, node] of (fragment?.nodes ?? []).entries()) {
    const reason =
      node.type === "Comment" ? undefined : precedingReason(fragment?.nodes ?? [], index);

    if (reason !== undefined)
      collector.suppressed.push({ start: node.start, end: node.end, reason });

    walkNode(collector, node, scope);
  }
};

export const walkMarkup = (fragment: AST.Fragment, source: string) => {
  const collector: Collector = { source, findings: [], segments: [], suppressed: [] };

  walkFragment(collector, fragment, { element: "template", inSvg: false });

  return {
    findings: collector.findings,
    segments: collector.segments,
    suppressed: collector.suppressed,
  };
};

import { common, createLowlight } from "lowlight";

const lowlight = createLowlight(common);

const KEYWORD_CLASS = "text-red-700 dark:text-red-400";
const TITLE_CLASS = "text-purple-700 dark:text-purple-400";
const LITERAL_CLASS = "text-cyan-700 dark:text-cyan-400";
const STRING_CLASS = "text-blue-700 dark:text-blue-400";
const BUILT_IN_CLASS = "text-orange-700 dark:text-orange-400";
const COMMENT_CLASS = "text-muted-foreground";
const TAG_CLASS = "text-green-700 dark:text-green-400";

const TOKEN_CLASS_BY_SCOPE: Record<string, string> = {
  "hljs-doctag": KEYWORD_CLASS,
  "hljs-keyword": KEYWORD_CLASS,
  "hljs-template-tag": KEYWORD_CLASS,
  "hljs-template-variable": KEYWORD_CLASS,
  "hljs-type": KEYWORD_CLASS,
  "hljs-title": TITLE_CLASS,
  "hljs-attr": LITERAL_CLASS,
  "hljs-attribute": LITERAL_CLASS,
  "hljs-literal": LITERAL_CLASS,
  "hljs-meta": LITERAL_CLASS,
  "hljs-number": LITERAL_CLASS,
  "hljs-operator": LITERAL_CLASS,
  "hljs-variable": LITERAL_CLASS,
  "hljs-selector-attr": LITERAL_CLASS,
  "hljs-selector-class": LITERAL_CLASS,
  "hljs-selector-id": LITERAL_CLASS,
  "hljs-regexp": STRING_CLASS,
  "hljs-string": STRING_CLASS,
  "hljs-built_in": BUILT_IN_CLASS,
  "hljs-symbol": BUILT_IN_CLASS,
  "hljs-comment": COMMENT_CLASS,
  "hljs-code": COMMENT_CLASS,
  "hljs-formula": COMMENT_CLASS,
  "hljs-name": TAG_CLASS,
  "hljs-quote": TAG_CLASS,
  "hljs-selector-tag": TAG_CLASS,
  "hljs-selector-pseudo": TAG_CLASS,
};

type HighlightRoot = ReturnType<(typeof lowlight)["highlight"]>;
type RootChild = HighlightRoot["children"][number];
type HastElement = Extract<RootChild, { type: "element" }>;
type HastNode = RootChild | HastElement["children"][number];

export interface HighlightedSpan {
  readonly className: string | undefined;
  readonly text: string;
}

const classNamesOf = (element: HastElement): readonly string[] => {
  const value = element.properties.className;

  return value?.map(String) ?? [];
};

const classForElement = (element: HastElement) => {
  const names = classNamesOf(element);
  if (names.includes("hljs-variable") && names.includes("language_")) return KEYWORD_CLASS;
  const scope = names.find((name) => TOKEN_CLASS_BY_SCOPE[name] !== undefined);
  return scope === undefined ? undefined : TOKEN_CLASS_BY_SCOPE[scope];
};

const collectSpans = (
  nodes: readonly HastNode[],
  inherited: string | undefined,
): HighlightedSpan[] =>
  nodes.flatMap((node) => {
    if (node.type === "text") return [{ className: inherited, text: node.value }];
    if (node.type !== "element") return [];
    return collectSpans(node.children, classForElement(node) ?? inherited);
  });

export const highlightCode = (code: string, language: string | null) => {
  if (!(language && lowlight.registered(language))) return null;

  try {
    return collectSpans(lowlight.highlight(language, code).children, undefined);
  } catch {
    return null;
  }
};

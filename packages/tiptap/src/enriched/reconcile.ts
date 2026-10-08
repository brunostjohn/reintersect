import type { JSONContent } from "@tiptap/core";

export interface ReconcileCodeBlockLanguagesOptions {
  readonly previous: JSONContent;
  readonly next: JSONContent;
}

const collectLanguages = (node: JSONContent, languages: string[]): string[] => {
  if (node.type === "codeBlock" && typeof node.attrs?.language === "string") {
    languages.push(node.attrs.language);
  }
  for (const child of node.content ?? []) {
    collectLanguages(child, languages);
  }
  return languages;
};

const applyLanguages = (
  node: JSONContent,
  languages: readonly string[],
  cursor: { index: number },
): JSONContent => {
  const withChildren = node.content
    ? { ...node, content: node.content.map((child) => applyLanguages(child, languages, cursor)) }
    : node;

  if (node.type !== "codeBlock") return withChildren;

  const language = languages[cursor.index];
  cursor.index += 1;
  if (language === undefined) return withChildren;
  return { ...withChildren, attrs: { ...withChildren.attrs, language } };
};

export const reconcileCodeBlockLanguages = (
  options: ReconcileCodeBlockLanguagesOptions,
): JSONContent => {
  const languages = collectLanguages(options.previous, []);
  if (!languages.length) return options.next;
  return applyLanguages(options.next, languages, { index: 0 });
};

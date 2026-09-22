import { linearDescriptionDocument } from "./linearDescription";

export const githubReadmeDocument = (markdown: string, repo: string) => {
  const document = linearDescriptionDocument(markdown);
  const content = document.content ?? [];
  const [first] = content;
  const title = first?.content
    ?.map((node) => node.text ?? "")
    .join("")
    .trim();
  const matchesTitle =
    (first?.type === "heading" || first?.type === "paragraph") &&
    first.content?.every((node) => node.type === "text") &&
    title?.toLowerCase() === repo.trim().toLowerCase();

  return { ...document, content: matchesTitle ? content.slice(1) : content };
};

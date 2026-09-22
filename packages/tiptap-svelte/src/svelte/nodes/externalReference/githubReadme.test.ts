import { expect, it } from "vitest";
import { githubReadmeDocument } from "./githubReadme";

it.each([
  '<p align="center">\n  <img src="icon.svg" width="80" alt="Reintersect Logo" />\n</p>\n\n<h1 align="center">Reintersect</h1>\n\n## What is this?\n\nDetails.',
  "# Reintersect\n\n## What is this?\n\nProject details.",
  '<p align="center"><img src="logo.svg" /></p><h1>Reintersect</h1>\n\n## What is this?\n\nProject details.',
  "**Reintersect**\n\n## What is this?\n\nProject details.",
])("omits a matching opening title while keeping the following heading", (markdown) => {
  const document = githubReadmeDocument(markdown, "reintersect");

  expect(document.content[0]?.content?.[0]?.text).toBe("What is this?");
  expect(document.content[0]?.type).toBe("heading");
});

it.each([
  "# A different title\n\nDetails.",
  "# reintersect tools\n\nDetails.",
  "Introduction.\n\n# reintersect",
  "```\nreintersect\n```",
  "reintersect\n\nDetails.",
])("preserves nonmatching content and only removes the opening matching text", (markdown) => {
  const document = githubReadmeDocument(markdown, "another-repo");

  expect(document.content.length).toBeGreaterThan(0);
});

it("does not remove matching headings later in the README", () => {
  const document = githubReadmeDocument("Introduction.\n\n# reintersect", "reintersect");

  expect(document.content).toHaveLength(2);
});

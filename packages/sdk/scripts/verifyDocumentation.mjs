import { readFile } from "node:fs/promises";
import { Array, pipe } from "effect";

// packages/jsx is consumed as source and inlined into the sdk's published
// lanes, so it no longer emits a dist to read. Its JSDoc is verified through
// the declarations that actually ship.
const [asyncDeclaration, effectDeclaration, sdkReadme] = await Promise.all([
  readFile(new URL("../dist/index.d.mts", import.meta.url), "utf8"),
  readFile(new URL("../dist/effect/index.d.mts", import.meta.url), "utf8"),
  readFile(new URL("../README.md", import.meta.url), "utf8"),
]);

const asyncSnippets = [
  "Promise-based Reintersect client",
  "Creates a Promise-based Reintersect client",
  "The supplied API key is invalid or has been revoked",
  "Schema for a circle visible to the current API key",
];
const effectSnippets = ["Effect-native Reintersect client", "Layer constructors"];

const imageNames = [
  "jsx-paragraph.png",
  "jsx-blockquote.png",
  "jsx-unordered-list.png",
  "jsx-ordered-list.png",
  "jsx-list-item.png",
  "jsx-heading.png",
  "jsx-code-block.png",
  "jsx-horizontal-rule.png",
  "jsx-hard-break.png",
  "jsx-emoji.png",
  "jsx-mention.png",
  "jsx-image.png",
  "jsx-file.png",
  "jsx-bold.png",
  "jsx-italic.png",
  "jsx-strike.png",
  "jsx-underline.png",
  "jsx-code.png",
  "jsx-link.png",
];

const missingSdkSnippets = pipe(
  [...asyncSnippets, ...effectSnippets],
  Array.filter(
    (snippet) => !(asyncDeclaration.includes(snippet) || effectDeclaration.includes(snippet)),
  ),
);
const missingImages = pipe(
  imageNames,
  Array.filter(
    (name) =>
      ![asyncDeclaration, effectDeclaration].every((declaration) =>
        declaration.includes(`https://developers.cdn.reintersect.com/sdk-jsx-docs/${name}`),
      ),
  ),
);
const missingReadmeImages = pipe(
  imageNames,
  Array.filter(
    (name) => !sdkReadme.includes(`https://developers.cdn.reintersect.com/sdk-jsx-docs/${name}`),
  ),
);

if (missingSdkSnippets.length > 0 || missingImages.length > 0 || missingReadmeImages.length > 0) {
  throw new Error(
    `Published package is missing documentation: ${[
      ...missingSdkSnippets,
      ...missingImages,
      ...missingReadmeImages,
    ].join(", ")}`,
  );
}

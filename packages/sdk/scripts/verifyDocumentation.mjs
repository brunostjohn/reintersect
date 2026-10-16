import { readdir, readFile } from "node:fs/promises";
import { Array, pipe } from "effect";

const declarationNames = pipe(
  await readdir(new URL("../dist/", import.meta.url), { recursive: true }),
  Array.filter((name) => name.endsWith(".d.mts")),
);

const readLaneDeclarations = async (isEffectLane) =>
  pipe(
    await Promise.all(
      pipe(
        declarationNames,
        Array.filter((name) => name.startsWith("effect/") === isEffectLane),
        Array.map((name) => readFile(new URL(`../dist/${name}`, import.meta.url), "utf8")),
      ),
    ),
    Array.join("\n"),
  );

// packages/jsx is consumed as source and inlined into the sdk's published
// lanes, so it no longer emits a dist to read. Its JSDoc is verified through
// the declarations that actually ship.
const [asyncDeclaration, effectDeclaration, sdkReadme] = await Promise.all([
  readLaneDeclarations(false),
  readLaneDeclarations(true),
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

const documentedImportsCheck = new URL(
  "../../../docs-public/scripts/check-sdk-imports.mjs",
  import.meta.url,
);

await import(documentedImportsCheck.href);

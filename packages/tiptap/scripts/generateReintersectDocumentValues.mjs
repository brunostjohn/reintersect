import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { emojis } from "@tiptap/extension-emoji";
import { Array, Effect, HashSet, Order, pipe } from "effect";
import { common, createLowlight } from "lowlight";

const require = createRequire(import.meta.url);
const lowlightRequire = createRequire(require.resolve("lowlight"));
const highlight = lowlightRequire("highlight.js/lib/core");
const mimeDatabase = require("mime-db");
const EMOJI_PRESENTATION_WITHOUT_FALLBACK_IMAGE = HashSet.make(
  "female_sign",
  "male_sign",
  "medical_symbol",
);
const DEFAULT_PRESENTATION_WITHOUT_FALLBACK_IMAGE = HashSet.make(
  "ballet_dancer",
  "curly_hair",
  "distorted_face",
  "fight_cloud",
  "hairy_creature",
  "landslide",
  "no_hair",
  "orca",
  "red_hair",
  "treasure_chest",
  "trombone",
  "white_hair",
);
const FALLBACK_IMAGE_CHARACTER = /\/([0-9a-f]+(?:-[0-9a-f]+)*)\.png$/u;
const VARIATION_SELECTOR = "\uFE0F";
const FALLBACK_IMAGE_BASE = "https://cdn.jsdelivr.net/npm/emoji-datasource-apple/img/apple/64/";
const FORMATTER_LINE_WIDTH = 100;
const WIDE_CHARACTER = /\p{Emoji_Presentation}/u;
const ZERO_WIDTH_CHARACTER = /\p{Cf}|\p{Me}|\p{Mn}/u;
const outputPaths = (fileName) =>
  pipe(
    ["jsx", "api"],
    Array.map((packageName) =>
      fileURLToPath(new URL(`../../${packageName}/src/${fileName}.generated.ts`, import.meta.url)),
    ),
  );
const codeBlockLanguageAliases = pipe(
  Object.entries(common),
  Array.flatMap(([name, definition]) => {
    const { aliases = [] } = definition(highlight);

    if (!Array.isArray(aliases) || Array.some(aliases, (alias) => typeof alias !== "string")) {
      throw new Error(`${name} aliases must be strings.`);
    }

    return aliases;
  }),
);
const codeBlockLanguages = pipe(
  createLowlight(common).listLanguages(),
  Array.appendAll(codeBlockLanguageAliases),
  Array.sort(Order.string),
);
const emojiNames = pipe(
  emojis,
  Array.map(({ name }) => name),
  Array.sort(Order.string),
);
const normalizeEmojiCharacter = (character) => character.replaceAll(VARIATION_SELECTOR, "");
const fallbackImageCharacter = ({ emoji, fallbackImage, name }) => {
  if (typeof fallbackImage !== "string") return undefined;

  const encoded = FALLBACK_IMAGE_CHARACTER.exec(fallbackImage)?.[1];
  if (encoded === undefined) {
    throw new Error(`Emoji ${name} has malformed fallback character metadata.`);
  }

  const character = String.fromCodePoint(
    ...pipe(
      encoded.split("-"),
      Array.map((codePoint) => Number.parseInt(codePoint, 16)),
    ),
  );
  if (normalizeEmojiCharacter(character) !== normalizeEmojiCharacter(emoji)) {
    throw new Error(`Emoji ${name} fallback character does not match its configured character.`);
  }

  return character;
};
const canonicalEmojiCharacter = (emoji) => {
  if (typeof emoji.emoji !== "string" || emoji.emoji.length === 0) {
    throw new Error(`Emoji ${emoji.name} must define a character.`);
  }

  const fallbackCharacter = fallbackImageCharacter(emoji);
  if (fallbackCharacter !== undefined) return fallbackCharacter;
  if (HashSet.has(DEFAULT_PRESENTATION_WITHOUT_FALLBACK_IMAGE, emoji.name)) return emoji.emoji;
  if (HashSet.has(EMOJI_PRESENTATION_WITHOUT_FALLBACK_IMAGE, emoji.name)) {
    return `${emoji.emoji}${VARIATION_SELECTOR}`;
  }

  throw new Error(`Emoji ${emoji.name} lacks canonical presentation metadata.`);
};
const emojiCharacters = pipe(
  emojis,
  Array.filter(({ name }) => !name.startsWith("regional_indicator_")),
  Array.map((emoji) => [emoji.name, canonicalEmojiCharacter(emoji)]),
  Array.sort(Order.mapInput(Order.string, ([name]) => name)),
);
const fallbackImageFile = ({ fallbackImage, name }) => {
  if (fallbackImage === undefined) return null;
  if (!(fallbackImage.startsWith(FALLBACK_IMAGE_BASE) && fallbackImage.endsWith(".png"))) {
    throw new Error(`Emoji ${name} has a fallback image outside ${FALLBACK_IMAGE_BASE}.`);
  }

  return fallbackImage.slice(FALLBACK_IMAGE_BASE.length, -".png".length);
};
const standardEmojiCatalog = pipe(
  emojis,
  Array.map((emoji) => {
    if (typeof emoji.emoji !== "string" || emoji.emoji.length === 0) {
      throw new Error(`Emoji ${emoji.name} must define a character.`);
    }
    if (typeof emoji.version !== "number") {
      throw new Error(`Emoji ${emoji.name} must define a numeric version.`);
    }

    const character = emoji.name.startsWith("regional_indicator_")
      ? emoji.emoji
      : canonicalEmojiCharacter(emoji);

    return [emoji.name, character, emoji.shortcodes, emoji.version, fallbackImageFile(emoji)];
  }),
);
const mimeTypes = pipe(Object.keys(mimeDatabase), Array.sort(Order.string));

const assertUnique = (name, values) => {
  if (values.length !== HashSet.size(HashSet.fromIterable(values))) {
    throw new Error(`${name} must contain unique values.`);
  }
};

assertUnique("Code block languages", codeBlockLanguages);
assertUnique("Emoji names", emojiNames);
assertUnique(
  "Emoji characters",
  pipe(
    emojiCharacters,
    Array.map(([, character]) => normalizeEmojiCharacter(character)),
  ),
);
assertUnique("MIME types", mimeTypes);

const renderTuple = (name, description, values) => `/** ${description} */
export const ${name} = Object.freeze([
${pipe(
  values,
  Array.map((value) => `  ${JSON.stringify(value)},`),
  Array.join("\n"),
)}
] as const);`;

const renderEmojiCharacters = (values) => `/** Internal emoji characters keyed by canonical name. */
export const ReintersectEmojiCharacters: ReadonlyArray<readonly [ReintersectEmojiName, string]> =
  Object.freeze([
${pipe(
  values,
  Array.map(([key, value]) => `    [${JSON.stringify(key)}, ${JSON.stringify(value)}],`),
  Array.join("\n"),
)}
  ] as const);`;

const formattedWidth = (line) =>
  pipe(
    [...line],
    Array.reduce(0, (width, character) => {
      if (WIDE_CHARACTER.test(character)) return width + 2;
      if (ZERO_WIDTH_CHARACTER.test(character)) return width;

      return width + 1;
    }),
  );

const renderStandardEmoji = ([name, character, shortcodes, version, fallbackImage]) => {
  const values = [
    JSON.stringify(name),
    JSON.stringify(character),
    `[${pipe(shortcodes, Array.map(JSON.stringify), Array.join(", "))}]`,
    JSON.stringify(version),
    JSON.stringify(fallbackImage),
  ];
  const line = `  [${values.join(", ")}],`;

  return formattedWidth(line) <= FORMATTER_LINE_WIDTH
    ? line
    : `  [\n${pipe(
        values,
        Array.map((value) => `    ${value},`),
        Array.join("\n"),
      )}\n  ],`;
};

const catalogSource = `// Generated from Reintersect's configured document catalogs.
// Do not edit this file directly.

${renderTuple(
  "ReintersectCodeBlockLanguages",
  "Every language accepted by the `language` property of `CodeBlock`.",
  codeBlockLanguages,
)}

/** A language accepted by the "language" property of CodeBlock. */
export type ReintersectCodeBlockLanguage = (typeof ReintersectCodeBlockLanguages)[number];

${renderTuple(
  "ReintersectEmojiNames",
  "Every emoji name accepted by the `name` property of `Emoji`.",
  emojiNames,
)}

/** An emoji name accepted by the "name" property of Emoji. */
export type ReintersectEmojiName = (typeof ReintersectEmojiNames)[number];

${renderTuple(
  "ReintersectMimeTypes",
  "Every media type accepted when uploading an `Image` or `File`.",
  mimeTypes,
)}

/** A valid media type accepted when uploading an Image or File. */
export type ReintersectMimeType = (typeof ReintersectMimeTypes)[number];
`;

const emojiSource = `// Generated from Reintersect's configured emoji catalog.
// Do not edit this file directly.

import type { ReintersectEmojiName } from "./documentValues.generated";

${renderEmojiCharacters(emojiCharacters)}
`;

const standardEmojiSource = `// Generated from Reintersect's configured emoji catalog.
// Do not edit this file directly.

/** Base URL of every standard emoji's fallback image. */
export const STANDARD_EMOJI_FALLBACK_IMAGE_BASE =
  "${FALLBACK_IMAGE_BASE}";

/**
 * Standard emoji in catalog order: node name, rendered character, every shortcode, Unicode emoji
 * version, and fallback image file under \`STANDARD_EMOJI_FALLBACK_IMAGE_BASE\`.
 */
export const StandardEmojiCatalog: ReadonlyArray<
  readonly [
    name: string,
    character: string,
    shortcodes: ReadonlyArray<string>,
    version: number,
    fallbackImage: string | null,
  ]
> = Object.freeze([
${pipe(standardEmojiCatalog, Array.map(renderStandardEmoji), Array.join("\n"))}
]);
`;
const outputs = pipe(
  outputPaths("documentValues"),
  Array.map((outputPath) => ({ outputPath, source: catalogSource })),
  Array.appendAll(
    pipe(
      outputPaths("emojiCharacters"),
      Array.map((outputPath) => ({ outputPath, source: emojiSource })),
    ),
  ),
  Array.append({
    outputPath: fileURLToPath(
      new URL("../src/isomorphic/standardEmojis.generated.ts", import.meta.url),
    ),
    source: standardEmojiSource,
  }),
);
const writeCatalog = Effect.fn("reintersectDocumentCatalog.write")(({ outputPath, source }) =>
  Effect.tryPromise({
    try: () => writeFile(outputPath, source),
    catch: (cause) => new Error(`Failed to write ${outputPath}.`, { cause }),
  }),
);

await Effect.runPromise(
  Effect.forEach(outputs, writeCatalog, { concurrency: "unbounded", discard: true }),
);

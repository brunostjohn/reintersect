// i18n-ignore-file: highlight.js language extension table
import type { FileNameAndMimeType } from "./types.ts";
import { filePreviewExtension } from "@reintersect/effect/types/filePreviewKind";
import { Array, HashMap, Option, pipe, Record, String } from "effect";

const EXTENSIONS_BY_LANGUAGE: Record.ReadonlyRecord<string, string> = {
  typescript: "ts tsx",
  javascript: "js mjs cjs jsx",
  markdown: "md markdown",
  xml: "svelte html htm xml",
  yaml: "yml yaml",
  bash: "sh bash zsh env",
  python: "py",
  ruby: "rb",
  rust: "rs",
  go: "go",
  java: "java",
  kotlin: "kt",
  swift: "swift",
  c: "c h",
  cpp: "cpp hpp",
  csharp: "cs",
  php: "php",
  sql: "sql",
  json: "json jsonc",
  css: "css",
  ini: "toml ini cfg conf",
  graphql: "graphql",
  dockerfile: "dockerfile",
  makefile: "makefile",
};

const PLAIN_TEXT_EXTENSIONS: ReadonlyArray<string> = ["txt", "log"];

const LANGUAGE_BY_TEXT_MIME_TYPE: Record.ReadonlyRecord<string, string> = {
  "text/x-python": "python",
  "text/javascript": "javascript",
  "text/css": "css",
  "text/html": "xml",
  "text/markdown": "markdown",
};

const LANGUAGE_BY_EXTENSION = HashMap.fromIterable(
  Array.flatMap(Record.toEntries(EXTENSIONS_BY_LANGUAGE), ([language, extensions]) =>
    pipe(
      extensions,
      String.split(" "),
      Array.map((extension) => [extension, language] as const),
    ),
  ),
);

const languageForMimeType = (mimeType: string) =>
  pipe(
    mimeType,
    String.split(";"),
    Array.headNonEmpty,
    String.trim,
    String.toLowerCase,
    (normalized) => Record.get(LANGUAGE_BY_TEXT_MIME_TYPE, normalized),
  );

export const codeLanguageForFile = ({ fileName, mimeType }: FileNameAndMimeType) => {
  const extension = filePreviewExtension(fileName);

  if (PLAIN_TEXT_EXTENSIONS.includes(extension)) return null;

  return pipe(
    HashMap.get(LANGUAGE_BY_EXTENSION, extension),
    Option.orElse(() => languageForMimeType(mimeType)),
    Option.getOrNull,
  );
};

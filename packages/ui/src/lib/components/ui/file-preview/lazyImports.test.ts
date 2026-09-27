import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Array, pipe } from "effect";
import { describe, expect, it } from "vitest";

const ROOT = import.meta.dirname;

const HEAVY_PACKAGES = [
  "pdfjs-dist",
  "@aiden0z/pptx-renderer",
  "docx-preview",
  "jspreadsheet-ce",
  "jsuites",
  "odf-kit",
  "fontkit",
  "wavesurfer.js",
  "xlsx",
];

const STATIC_IMPORT =
  /^\s*import\s+(?!type\s)[^;]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']/gm;

const sourceFiles = pipe(
  readdirSync(ROOT, { recursive: true, encoding: "utf8" }),
  Array.filter((path) => /\.(ts|svelte)$/.test(path)),
);

const staticImports = (path: string) =>
  Array.map(
    [...readFileSync(join(ROOT, path), "utf8").matchAll(STATIC_IMPORT)],
    ([, from, bare]) => from ?? bare ?? "",
  );

const importsPackage = (specifier: string, name: string) =>
  specifier === name || specifier.startsWith(`${name}/`);

const heavyImportsOf = (path: string) =>
  Array.filter(staticImports(path), (specifier) =>
    HEAVY_PACKAGES.some((name) => importsPackage(specifier, name)),
  );

describe("file-preview lazy imports", () => {
  it("keeps heavy libraries out of static imports outside loaders and fixtures", () => {
    const offenders = pipe(
      sourceFiles,
      Array.filter((path) => !/^(loaders|fixtures)\//.test(path)),
      Array.flatMap((path) =>
        Array.map(heavyImportsOf(path), (specifier) => `${path}: ${specifier}`),
      ),
    );

    expect(offenders).toEqual([]);
  });

  it("imports xlsx statically only from the spreadsheet worker", () => {
    const xlsxImporters = Array.filter(sourceFiles, (path) =>
      staticImports(path).some((specifier) => importsPackage(specifier, "xlsx")),
    );

    expect(xlsxImporters).toEqual(["loaders/spreadsheet.worker.ts"]);
  });
});

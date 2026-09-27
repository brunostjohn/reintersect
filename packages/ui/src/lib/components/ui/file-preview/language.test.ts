import { describe, expect, it } from "vitest";
import { codeLanguageForFile } from "./language.ts";

describe("codeLanguageForFile", () => {
  it.each([
    ["index.ts", "application/octet-stream", "typescript"],
    ["App.tsx", "", "typescript"],
    ["server.mjs", "", "javascript"],
    ["Button.jsx", "", "javascript"],
    ["README.md", "text/markdown", "markdown"],
    ["Card.svelte", "", "xml"],
    ["page.htm", "", "xml"],
    ["compose.yml", "", "yaml"],
    ["deploy.zsh", "", "bash"],
    [".env", "", "bash"],
    ["main.py", "", "python"],
    ["lib.rs", "", "rust"],
    ["Program.cs", "", "csharp"],
    ["header.h", "", "c"],
    ["vector.hpp", "", "cpp"],
    ["tsconfig.jsonc", "", "json"],
    ["Cargo.toml", "", "ini"],
    ["nginx.conf", "", "ini"],
    ["schema.graphql", "", "graphql"],
    ["Dockerfile", "", "dockerfile"],
    ["src/Makefile", "", "makefile"],
    ["notes.txt", "text/plain", null],
    ["server.log", "text/x-python", null],
    ["script", "text/x-python; charset=utf-8", "python"],
    ["bundle", "text/javascript", "javascript"],
    ["page", "text/html", "xml"],
    ["styles", "TEXT/CSS", "css"],
    ["notes", "text/plain", null],
    ["archive.zip", "application/zip", null],
  ])("maps %s (%s) to %s", (fileName, mimeType, language) => {
    expect(codeLanguageForFile({ fileName, mimeType })).toBe(language);
  });
});

import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { fileTypeIcon } from "./fileTypeIcon.ts";

describe("fileTypeIcon", () => {
  it("prefers the extension over the MIME type", () => {
    expect(fileTypeIcon({ fileName: "scan.pdf", mimeType: "image/png" })).toEqual({
      category: "pdf",
      label: Option.some("PDF"),
      tone: "red",
    });
  });

  it.each([
    ["report", "application/pdf", "pdf"],
    ["clip", "video/mp4", "video"],
    ["bundle", "application/zip", "archive"],
    ["invite", "text/calendar; charset=utf-8", "calendar"],
    ["scene", "model/gltf-binary", "model"],
    ["notes", "text/plain", "text"],
    ["config", "application/json", "data"],
    ["deck", "application/vnd.apple.keynote", "presentation"],
    ["sheet", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "spreadsheet"],
    ["mystery", "application/octet-stream", "generic"],
    ["mystery", undefined, "generic"],
  ] as const)("falls back to the MIME type for %s (%s)", (fileName, mimeType, category) => {
    expect(fileTypeIcon({ fileName, mimeType }).category).toBe(category);
  });

  it("shows no label without an extension", () => {
    expect(fileTypeIcon({ fileName: "report", mimeType: "application/pdf" }).label).toEqual(
      Option.none(),
    );
    expect(fileTypeIcon({ fileName: "Dockerfile" })).toEqual({
      category: "code",
      label: Option.none(),
      tone: "cyan",
    });
  });

  it("labels an unknown extension as generic with its uppercased extension", () => {
    expect(fileTypeIcon({ fileName: "archive.backup" })).toEqual({
      category: "generic",
      label: Option.some("BACK"),
      tone: "slate",
    });
    expect(fileTypeIcon({ fileName: "photo.jfif", mimeType: "image/jpeg" })).toEqual({
      category: "image",
      label: Option.some("JFIF"),
      tone: "violet",
    });
  });

  it.each([
    ["photo.jpeg", "JPG"],
    ["compose.yml", "YAML"],
    ["Budget.numbers", "NUM"],
    ["Essay.pages", "PAGES"],
    ["font.woff2", "WOFF"],
    ["app.sqlite", "DB"],
  ])("uses the conventional label for %s", (fileName, label) => {
    expect(fileTypeIcon({ fileName }).label).toEqual(Option.some(label));
  });

  it("treats a .key file with a text MIME type as text, not Keynote", () => {
    expect(fileTypeIcon({ fileName: "server.key", mimeType: "text/plain" }).category).toBe("text");
    expect(fileTypeIcon({ fileName: "Talk.key", mimeType: "" }).category).toBe("presentation");
  });

  it.each([
    ["a.pdf", "pdf", "red"],
    ["a.docx", "document", "blue"],
    ["a.odt", "document", "blue"],
    ["a.rtf", "document", "blue"],
    ["a.pages", "document", "blue"],
    ["a.xlsx", "spreadsheet", "green"],
    ["a.csv", "spreadsheet", "green"],
    ["a.numbers", "spreadsheet", "green"],
    ["a.pptx", "presentation", "orange"],
    ["a.key", "presentation", "orange"],
    ["a.png", "image", "violet"],
    ["a.heic", "image", "violet"],
    ["a.svg", "image", "violet"],
    ["a.mp4", "video", "indigo"],
    ["a.mp3", "audio", "pink"],
    ["a.flac", "audio", "pink"],
    ["a.ttf", "font", "teal"],
    ["a.woff2", "font", "teal"],
    ["a.zip", "archive", "amber"],
    ["a.epub", "ebook", "amber"],
    ["a.ts", "code", "cyan"],
    ["a.svelte", "code", "cyan"],
    ["a.sql", "database", "cyan"],
    ["a.json", "data", "slate"],
    ["a.toml", "data", "slate"],
    ["a.md", "text", "slate"],
    ["a.log", "text", "slate"],
    ["a.psd", "design", "fuchsia"],
    ["a.dmg", "disk", "zinc"],
    ["a.ics", "calendar", "sky"],
    ["a.vcf", "contact", "sky"],
    ["a.eml", "mail", "sky"],
    ["a.glb", "model", "lime"],
  ])("maps %s to %s in %s", (fileName, category, tone) => {
    expect(fileTypeIcon({ fileName })).toMatchObject({ category, tone });
  });

  it.each([
    "png jpg jpeg gif webp avif heic heif bmp tif tiff svg ico",
    "pdf docx dotx doc odt rtf xlsx xlsm xlsb xls ods csv tsv pptx potx ppsx ppt odp",
    "mp3 wav m4a aac ogg oga flac opus weba ttf otf woff woff2 ttc pages numbers key",
    "txt md markdown json jsonc yaml yml toml xml html htm css",
    "js mjs cjs ts tsx jsx svelte py rb go rs java kt swift c h cpp hpp cs php",
    "sh bash zsh sql log ini cfg conf env graphql",
  ])("recognises every preview extension in %s", (extensions) => {
    for (const extension of extensions.split(" ")) {
      expect(fileTypeIcon({ fileName: `file.${extension}` }).category).not.toBe("generic");
    }
  });
});

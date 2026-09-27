import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Exit } from "effect";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { FilePreviewDecodeError } from "#lib/components/ui/file-preview/errors.js";
import { loadOdtHtml } from "./odt.ts";

const MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;

const contentXml = (paragraph: string) => `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.2">
  <office:body><office:text><text:p>${paragraph}</text:p></office:text></office:body>
</office:document-content>`;

const utf8 = (text: string) => new Uint8Array(Buffer.from(text));

const buildOdt = (paragraph: string) =>
  zipSync({
    mimetype: [utf8("application/vnd.oasis.opendocument.text"), { level: 0 }],
    "META-INF/manifest.xml": utf8(MANIFEST),
    "content.xml": utf8(contentXml(paragraph)),
  });

describe("loadOdtHtml", () => {
  it("renders the fixture document with its heading", async () => {
    const fixture = readFileSync(join(import.meta.dirname, "..", "fixtures", "sample.odt"));

    const html = await Effect.runPromise(loadOdtHtml(new Uint8Array(fixture)));

    expect(html).toContain("<h1");
    expect(html).toContain("Reintersect sample document");
  });

  it("never emits script markup from document text", async () => {
    const html = await Effect.runPromise(
      loadOdtHtml(buildOdt("Safe &lt;script&gt;alert(1)&lt;/script&gt; text")),
    );

    expect(html).toContain("Safe");
    expect(html).not.toMatch(/<script/i);
  });

  it("removes javascript links that odf-kit passes through", async () => {
    const html = await Effect.runPromise(
      loadOdtHtml(
        buildOdt('<text:a xlink:type="simple" xlink:href="javascript:alert(1)">click</text:a>'),
      ),
    );

    expect(html).toContain("click");
    expect(html).not.toContain("javascript:");
  });

  it("fails with a decode error on bytes that are not an ODT archive", async () => {
    const exit = await Effect.runPromiseExit(loadOdtHtml(new Uint8Array([1, 2, 3, 4])));

    expect(exit).toEqual(Exit.fail(new FilePreviewDecodeError()));
  });
});

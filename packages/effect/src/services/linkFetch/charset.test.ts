import { describe, expect, it } from "@effect/vitest";
import { decodeHtml, sniffCharset } from "#services/linkFetch/charset";

const encoder = new TextEncoder();

const latin1Page = (head: string) =>
  Uint8Array.from([...encoder.encode(`${head}<title>Caf`), 0xe9, ...encoder.encode("</title>")]);

describe("sniffCharset", () => {
  it("prefers the header charset", () => {
    expect(
      sniffCharset(latin1Page('<meta charset="utf-8">'), "text/html; charset=ISO-8859-1"),
    ).toBe("windows-1252");
  });

  it("reads a quoted header charset", () => {
    expect(sniffCharset(new Uint8Array(), 'text/html; charset="shift_jis"')).toBe("shift_jis");
  });

  it("falls back to the meta charset when the header has none", () => {
    expect(sniffCharset(latin1Page('<meta charset="iso-8859-1">'), "text/html")).toBe(
      "windows-1252",
    );
  });

  it("falls back to the meta charset when the header names an unknown one", () => {
    expect(sniffCharset(latin1Page("<meta charset=latin1>"), "text/html; charset=bogus")).toBe(
      "windows-1252",
    );
  });

  it("reads the http-equiv content type", () => {
    expect(
      sniffCharset(
        latin1Page(`<meta http-equiv="Content-Type" content="text/html; charset=windows-1251">`),
        "",
      ),
    ).toBe("windows-1251");
  });

  it("ignores a declaration past the first kilobyte", () => {
    expect(
      sniffCharset(latin1Page(`${" ".repeat(1100)}<meta charset="iso-8859-1">`), "text/html"),
    ).toBe("utf-8");
  });

  it("treats a utf-16 meta declaration as utf-8", () => {
    expect(sniffCharset(latin1Page('<meta charset="utf-16">'), "text/html")).toBe("utf-8");
  });

  it("defaults to utf-8", () => {
    expect(sniffCharset(encoder.encode("<title>Plain</title>"), "text/html")).toBe("utf-8");
  });
});

describe("decodeHtml", () => {
  it("decodes with the sniffed charset", () => {
    expect(decodeHtml(latin1Page('<meta charset="iso-8859-1">'), "text/html")).toContain(
      "<title>Café</title>",
    );
  });
});

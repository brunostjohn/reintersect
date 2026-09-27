import { Effect, Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import {
  TEXT_MAX_BYTES,
  TEXT_PREVIEW_MAX_BYTES,
  TEXT_PREVIEW_MAX_LINE_CHARS,
  TEXT_PREVIEW_MAX_LINES,
} from "#lib/components/ui/file-preview/limits.js";
import { loadBytes } from "./byteCache.ts";
import {
  decodeText,
  loadTextFile,
  sniffText,
  storedTextPreview,
  textPreviewPrefix,
} from "./text.ts";

vi.mock("./byteCache.ts", () => ({ loadBytes: vi.fn() }));

const encode = (text: string) => new TextEncoder().encode(text);

describe("sniffText", () => {
  it("rejects binary content with a NUL byte", () => {
    expect(sniffText(new Uint8Array([0x25, 0x50, 0x00, 0x46]))).toBe(false);
  });

  it("rejects invalid UTF-8", () => {
    expect(sniffText(new Uint8Array([0x61, 0xff, 0xfe, 0x62]))).toBe(false);
  });

  it("accepts valid UTF-8", () => {
    expect(sniffText(encode('const greeting = "héllo 👋";\n'))).toBe(true);
  });

  it("accepts a prefix that ends inside a multibyte sequence", () => {
    const bytes = encode("ok 👋");

    expect(sniffText(bytes.subarray(0, bytes.length - 2))).toBe(true);
  });
});

describe("decodeText", () => {
  it("strips a byte order mark", () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...encode("title")]))).toBe("title");
  });

  it("replaces invalid sequences instead of failing", () => {
    expect(decodeText(new Uint8Array([0x61, 0xff, 0x62]))).toBe("a�b");
  });
});

describe("loadTextFile", () => {
  it("loads a truncated text prefix and counts its lines", async () => {
    const bytes = encode("one\ntwo\nthree 👋");
    vi.mocked(loadBytes).mockReturnValue(
      Effect.succeed({ bytes: bytes.subarray(0, bytes.length - 1), truncated: true }),
    );

    const file = await Effect.runPromise(
      loadTextFile({ inline: "https://api.test/notes.txt" }, 10),
    );

    expect(file).toEqual({ text: "one\ntwo\nthree ", truncated: true, lineCount: 3 });
    expect(loadBytes).toHaveBeenCalledWith(
      { inline: "https://api.test/notes.txt" },
      { maxBytes: TEXT_MAX_BYTES, truncate: true },
    );
  });
});

describe("textPreviewPrefix", () => {
  const prefix = (text: string, delimited = false) =>
    Option.getOrThrow(textPreviewPrefix(encode(text), { delimited }));

  const lines = (count: number, width = 8) =>
    Array.from({ length: count }, (_, index) => `${index}`.padEnd(width, "x")).join("\n");

  it("keeps a small file whole and marks it complete", () => {
    expect(prefix("one\ntwo\n")).toEqual({ text: "one\ntwo\n", complete: true });
  });

  it("keeps an empty file as a complete empty preview", () => {
    expect(prefix("")).toEqual({ text: "", complete: true });
  });

  it("strips a byte order mark", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...encode("title\n")]);

    expect(Option.getOrThrow(textPreviewPrefix(bytes))).toEqual({
      text: "title\n",
      complete: true,
    });
  });

  it("rejects binary and invalid UTF-8", () => {
    expect(Option.isNone(textPreviewPrefix(new Uint8Array([0x61, 0x00, 0x62])))).toBe(true);
    expect(Option.isNone(textPreviewPrefix(new Uint8Array([0x61, 0xff, 0x62])))).toBe(true);
  });

  it("stops at the line cap", () => {
    const preview = prefix(lines(TEXT_PREVIEW_MAX_LINES + 20));

    expect(preview.text).toBe(lines(TEXT_PREVIEW_MAX_LINES));
    expect(preview.complete).toBe(false);
  });

  it("cuts at the last newline inside the byte cap", () => {
    const preview = prefix(lines(TEXT_PREVIEW_MAX_LINES, 400));

    expect(encode(preview.text).length).toBeLessThanOrEqual(TEXT_PREVIEW_MAX_BYTES);
    expect(preview.text).toBe(lines(15, 400));
    expect(preview.complete).toBe(false);
  });

  it("stores only the head of a single huge line", () => {
    const preview = prefix("A".repeat(TEXT_MAX_BYTES));

    expect(preview).toEqual({ text: "A".repeat(TEXT_PREVIEW_MAX_LINE_CHARS), complete: false });
  });

  it("cuts an overlong line in the middle and keeps the lines after it", () => {
    const preview = prefix(`short\n${"B".repeat(3000)}\nafter`);

    expect(preview.text).toBe(`short\n${"B".repeat(TEXT_PREVIEW_MAX_LINE_CHARS)}\nafter`);
    expect(preview.complete).toBe(false);
  });

  it("never splits a surrogate pair when cutting a long line", () => {
    const preview = prefix(`${"a".repeat(TEXT_PREVIEW_MAX_LINE_CHARS - 1)}👋${"a".repeat(2000)}`);

    expect(preview.text).toBe("a".repeat(TEXT_PREVIEW_MAX_LINE_CHARS - 1));
  });

  it("never ends inside a multibyte character when the byte cap lands mid-line", () => {
    const preview = prefix("é".repeat(4000));

    expect(preview.text).toBe("é".repeat(TEXT_PREVIEW_MAX_LINE_CHARS));
  });

  it("does not cut delimited text inside a quoted multi-line field", () => {
    const field = `"${"note line\n".repeat(20)}end"`;
    const row = `Ada,${field}`;
    const text = ["name,note", ...Array.from({ length: 60 }, () => row)].join("\n");
    const preview = prefix(text, true);
    const records = preview.text.split(`${field}\n`);

    expect(preview.complete).toBe(false);
    expect(preview.text.endsWith(field)).toBe(true);
    expect(records.length).toBeGreaterThan(1);
    expect(encode(preview.text).length).toBeLessThanOrEqual(TEXT_PREVIEW_MAX_BYTES);
  });

  it("counts quoted newlines as part of one delimited record", () => {
    const text = 'name,note\nAda,"one\ntwo"\nGrace,"three"\n';

    expect(prefix(text, true)).toEqual({ text, complete: true });
  });

  it("treats doubled quotes as an escape inside a delimited field", () => {
    const text = 'a,"say ""hi""\nthere"\nb,c';

    expect(prefix(text, true)).toEqual({ text, complete: true });
  });

  it("cuts delimited text at the byte cap when no record ends inside it", () => {
    const text = `"${"x".repeat(TEXT_PREVIEW_MAX_BYTES * 2)}"\nnext`;
    const preview = prefix(text, true);

    expect(preview.complete).toBe(false);
    expect(preview.text.startsWith('"x')).toBe(true);
    expect(preview.text.includes("next")).toBe(false);
  });
});

describe("storedTextPreview", () => {
  it("marks a stored preview complete when it holds every byte of the file", () => {
    expect(storedTextPreview("héllo", 6)).toEqual({ text: "héllo", complete: true });
  });

  it("marks a stored preview partial when the file is larger", () => {
    expect(storedTextPreview("héllo", 600)).toEqual({ text: "héllo", complete: false });
  });

  it("returns nothing without a stored preview", () => {
    expect(storedTextPreview(null, 6)).toBeUndefined();
    expect(storedTextPreview(undefined, 6)).toBeUndefined();
  });
});

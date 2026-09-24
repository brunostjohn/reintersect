import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import {
  GranolaReferenceDetails,
  GranolaReferenceTarget,
  parseGranolaDocumentUrl,
  parseGranolaReferenceUrl,
} from "./granola";

const NOTE_ID = "not_1d3tmYTlCICgjy";

const DOCUMENT_ID = "b383cc51-5acb-4218-81ce-b4ad668881e1";

const SHARE_TOKEN = "7c874ba8-daeb-4dd2-b395-5ee2d4c55118";

describe("Granola external reference recognition", () => {
  it.each([
    [
      `https://notes.granola.ai/d/${NOTE_ID}`,
      { kind: "note", identifier: NOTE_ID, url: `https://notes.granola.ai/d/${NOTE_ID}` },
    ],
    [
      `https://granola.ai/d/${NOTE_ID}/`,
      { kind: "note", identifier: NOTE_ID, url: `https://notes.granola.ai/d/${NOTE_ID}` },
    ],
    [
      `https://app.granola.ai/d/${NOTE_ID}?ref=slack`,
      { kind: "note", identifier: NOTE_ID, url: `https://notes.granola.ai/d/${NOTE_ID}` },
    ],
    [
      `https://notes.granola.ai/d/${DOCUMENT_ID.toUpperCase()}/?ref=slack`,
      { kind: "note", identifier: DOCUMENT_ID, url: `https://notes.granola.ai/d/${DOCUMENT_ID}` },
    ],
    [
      `https://notes.granola.ai/t/${DOCUMENT_ID}-00b881l8`,
      { kind: "note", identifier: DOCUMENT_ID, url: `https://notes.granola.ai/d/${DOCUMENT_ID}` },
    ],
    [
      `https://notes.granola.ai/t/${SHARE_TOKEN}`,
      { kind: "share", identifier: SHARE_TOKEN, url: `https://notes.granola.ai/t/${SHARE_TOKEN}` },
    ],
  ])("parses %s", (value, expected) => {
    const parsed = parseGranolaReferenceUrl(value);

    expect(parsed).toStrictEqual({ provider: "granola", ...expected });
    expect(Schema.is(GranolaReferenceTarget)(parsed)).toBe(true);
  });

  it.each([
    "https://notes.granola.ai/not_1d3tmYTlCICgjy",
    "https://notgranola.ai/d/not_1d3tmYTlCICgjy",
    "https://notes.granola.ai/d/fabia-moment-vol-3",
    "https://notes.granola.ai/t/fabia-moment-vol-3",
    "https://notes.granola.ai:8443/d/not_1d3tmYTlCICgjy",
    "https://user@notes.granola.ai/d/not_1d3tmYTlCICgjy",
    "ftp://notes.granola.ai/d/not_1d3tmYTlCICgjy",
    "https://notes.granola.ai\\d/not_1d3tmYTlCICgjy",
    "notes.granola.ai/d/not_1d3tmYTlCICgjy",
  ])("rejects unsafe or unsupported URL %s", (value) => {
    expect(parseGranolaReferenceUrl(value)).toBeUndefined();
  });

  it("rejects a target whose URL and identity disagree", () => {
    const parsed = parseGranolaReferenceUrl(`https://notes.granola.ai/d/${NOTE_ID}`);

    expect(parsed).toBeDefined();
    expect(Schema.is(GranolaReferenceTarget)({ ...parsed, identifier: "not_YIIGhgcwCeuFNT" })).toBe(
      false,
    );
    expect(Schema.is(GranolaReferenceTarget)({ ...parsed, kind: "share" })).toBe(false);
    expect(
      Schema.is(GranolaReferenceTarget)({
        ...parsed,
        url: `https://notes.granola.ai/t/${SHARE_TOKEN}`,
      }),
    ).toBe(false);
  });

  it("reads the document a share redirect names", () => {
    expect(
      parseGranolaDocumentUrl(`https://notes.granola.ai/d/${DOCUMENT_ID}?utm_medium=embedded`),
    ).toStrictEqual(Option.some(DOCUMENT_ID));
    expect(parseGranolaDocumentUrl(`/d/${DOCUMENT_ID.toUpperCase()}`)).toStrictEqual(
      Option.some(DOCUMENT_ID),
    );
    expect(
      parseGranolaDocumentUrl(
        "https://notes.granola.ai/t/76a445dd-02aa-4c11-8b6c-f329655ef0a8-00b881l8",
      ),
    ).toStrictEqual(Option.some("76a445dd-02aa-4c11-8b6c-f329655ef0a8"));
    expect(parseGranolaDocumentUrl("https://notes.granola.ai/")).toStrictEqual(Option.none());
    expect(parseGranolaDocumentUrl(`https://example.com/d/${DOCUMENT_ID}`)).toStrictEqual(
      Option.none(),
    );
  });

  it("decodes the placeholder display fields a note carries", () => {
    expect(
      Schema.is(GranolaReferenceDetails)({
        provider: "granola",
        identifier: NOTE_ID,
        url: `https://notes.granola.ai/d/${NOTE_ID}`,
        title: "Investor pitch framing",
        description: null,
      }),
    ).toBe(true);
  });
});

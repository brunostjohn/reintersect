/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { Option } from "effect";
import { longTextPreview, summarizeLongText } from "./chatUploadNodes";
import { insertedText, longPaste, textChange } from "./longPaste";

const LOG = `${"error: request timed out\n".repeat(1000)}done`;

describe("insertedText", () => {
  it("finds text pasted in the middle of a draft", () => {
    expect(insertedText("Look at this: . Thoughts?", "Look at this: STACK. Thoughts?")).toBe(
      "STACK",
    );
  });

  it("finds text pasted into an empty draft", () => {
    expect(insertedText("", "pasted")).toBe("pasted");
  });

  it("handles a paste that repeats the text around it", () => {
    expect(insertedText("aa", "aaaa")).toBe("aa");
  });
});

describe("longPaste", () => {
  it("turns a paste of 20,000 characters or more into an attachment", () => {
    const draft = "See the log: ";

    expect(longPaste(draft, `${draft}${LOG}`)).toEqual(Option.some(LOG));
  });

  it("leaves shorter pastes in the editor", () => {
    expect(Option.isNone(longPaste("", "a".repeat(19_999)))).toBe(true);
  });

  it("ignores typing that doesn't jump by 20,000 characters", () => {
    const long = "a".repeat(25_000);

    expect(Option.isNone(longPaste(long, `${long}b`))).toBe(true);
  });
});

describe("textChange", () => {
  it("doesn't treat a 25,000-character draft restored into the editor as a paste", () => {
    expect(textChange(null, "a".repeat(25_000))).toEqual({ kind: "seed" });
  });

  it("turns a long paste after typing into a pasted attachment", () => {
    expect(textChange("See the log: ", `See the log: ${LOG}`)).toEqual({
      kind: "pasted",
      text: LOG,
    });
  });

  it("treats ordinary typing as typing", () => {
    expect(textChange("Hel", "Hello")).toEqual({ kind: "typed" });
  });
});

describe("pasted text summary", () => {
  it("names the tile after the first non-empty line and counts lines", () => {
    expect(summarizeLongText("\n  First line  \nsecond")).toEqual({
      excerpt: "First line",
      lineCount: 3,
    });
  });

  it("keeps the preview within 60 lines", () => {
    expect(longTextPreview(LOG).split("\n")).toHaveLength(60);
  });
});

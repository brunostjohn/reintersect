import { HashMap } from "effect";
import { describe, expect, it } from "vitest";
import { countResourceCitations, countResourceCitationsByRef } from "./citations";

const resource = (partId: string, quote: string) => ({
  kind: "resource",
  provider: "linear",
  ref: "linear:issue:REI-482",
  label: "REI-482 · Retry the sync",
  url: "https://linear.app/acme/issue/REI-482",
  part: { partId, kind: "comment", url: null, author: "Dana", bot: false },
  quote,
  via: null,
});

const cited = (text: string, sources: readonly unknown[]) => ({
  type: "text",
  text,
  marks: [{ type: "provenance", attrs: { sources } }],
});

describe("countResourceCitations", () => {
  it("counts distinct resource parts and quotes across nested blocks and ignores messages", () => {
    const document = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            cited("First claim", [
              resource("comment:c1", "expires after ninety seconds"),
              { kind: "reply", ref: "reply-1", quote: "we should retry" },
            ]),
            cited("Restated claim", [resource("comment:c1", "expires after ninety seconds")]),
          ],
        },
        {
          type: "details",
          content: [
            {
              type: "paragraph",
              content: [cited("Second claim", [resource("body", "fails on page two")])],
            },
          ],
        },
      ],
    };

    expect(countResourceCitations(document)).toBe(2);
  });

  it("counts distinct citations per resource ref", () => {
    const document = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            cited("First claim", [
              resource("comment:c1", "expires after ninety seconds"),
              { ...resource("body", "retry once"), ref: "github:pr:acme/app#12" },
            ]),
            cited("Restated claim", [resource("comment:c1", "expires after ninety seconds")]),
            cited("Second claim", [resource("body", "fails on page two")]),
          ],
        },
      ],
    };

    expect(HashMap.toEntries(countResourceCitationsByRef(document)).sort()).toStrictEqual([
      ["github:pr:acme/app#12", 1],
      ["linear:issue:REI-482", 2],
    ]);
  });

  it("returns zero for a document without marks or with malformed ones", () => {
    expect(countResourceCitations({ type: "doc", content: [] })).toBe(0);
    expect(
      countResourceCitations({
        type: "doc",
        content: [{ type: "text", text: "x", marks: [{ type: "provenance", attrs: {} }] }],
      }),
    ).toBe(0);
  });
});

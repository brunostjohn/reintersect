import { describe, expect, it } from "vitest";
import { normalizeSegmentSpacing } from "./segments";

describe("normalizeSegmentSpacing", () => {
  it("adds a space between a member and following letter text", () => {
    expect(
      normalizeSegmentSpacing([
        { type: "member", memberId: "member-1" },
        { type: "text", text: "agreed", evidence: [] },
      ]),
    ).toEqual([
      { type: "member", memberId: "member-1" },
      { type: "text", text: " agreed", evidence: [] },
    ]);
  });

  it("does not add a space before punctuation or a possessive", () => {
    expect(
      normalizeSegmentSpacing([
        { type: "member", memberId: "member-1" },
        { type: "text", text: "'s plan", evidence: [] },
        { type: "member", memberId: "member-2" },
        { type: "text", text: ".", evidence: [] },
      ]),
    ).toEqual([
      { type: "member", memberId: "member-1" },
      { type: "text", text: "'s plan ", evidence: [] },
      { type: "member", memberId: "member-2" },
      { type: "text", text: ".", evidence: [] },
    ]);
  });
});

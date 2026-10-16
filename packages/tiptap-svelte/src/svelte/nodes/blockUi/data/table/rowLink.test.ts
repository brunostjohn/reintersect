import { describe, expect, it } from "vitest";
import { rowLinkTarget } from "./rowLink.ts";

describe("rowLinkTarget", () => {
  it("links the title cell when it has text", () => {
    expect(
      rowLinkTarget({
        href: "https://status.example.com/1",
        cells: [
          { key: "title", view: { kind: "text", text: "Checkout" } },
          { key: "owner", view: { kind: "text", text: "Ada" } },
        ],
      }),
    ).toEqual({ kind: "cell", key: "title" });
  });

  it("falls back to the first non-empty cell when the title is empty", () => {
    expect(
      rowLinkTarget({
        href: "https://status.example.com/1",
        cells: [
          { key: "title", view: { kind: "empty" } },
          { key: "runbook", view: { kind: "link", label: "Fix", href: "https://r.example.com" } },
          { key: "minutes", view: { kind: "number", value: 4 } },
        ],
      }),
    ).toEqual({ kind: "cell", key: "minutes" });
  });

  it("falls back to an icon link when no cell can carry the link", () => {
    expect(
      rowLinkTarget({
        href: "https://status.example.com/1",
        cells: [
          { key: "title", view: { kind: "empty" } },
          { key: "minutes", view: { kind: "empty" } },
        ],
      }),
    ).toEqual({ kind: "icon" });
  });

  it("links nothing in a row without an href", () => {
    expect(
      rowLinkTarget({
        href: undefined,
        cells: [{ key: "title", view: { kind: "text", text: "A" } }],
      }),
    ).toEqual({ kind: "none" });
  });
});

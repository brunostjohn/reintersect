import { describe, expect, it } from "vitest";
import { splitShortcodes } from "./splitShortcodes";

describe("splitShortcodes", () => {
  it("returns nothing for empty input", () => {
    expect(splitShortcodes("")).toEqual([]);
  });

  it("keeps text without shortcodes as one segment", () => {
    expect(splitShortcodes("Shipped the release")).toEqual([
      { kind: "text", text: "Shipped the release" },
    ]);
  });

  it("splits shortcodes out of surrounding text", () => {
    expect(splitShortcodes("Shipped :shipit: today")).toEqual([
      { kind: "text", text: "Shipped " },
      { kind: "shortcode", name: "shipit" },
      { kind: "text", text: " today" },
    ]);
  });

  it("keeps adjacent shortcodes without empty text between them", () => {
    expect(splitShortcodes(":shipit::party-parrot:")).toEqual([
      { kind: "shortcode", name: "shipit" },
      { kind: "shortcode", name: "party-parrot" },
    ]);
  });

  it("leaves names outside the shortcode alphabet as text", () => {
    expect(splitShortcodes("Ratio :A: and :x: stay")).toEqual([
      { kind: "text", text: "Ratio :A: and :x: stay" },
    ]);
  });

  it("keeps stray colons beside a shortcode in the text", () => {
    expect(splitShortcodes("time::shipit::now")).toEqual([
      { kind: "text", text: "time:" },
      { kind: "shortcode", name: "shipit" },
      { kind: "text", text: ":now" },
    ]);
  });

  it("splits repeated calls independently of regex state", () => {
    expect(splitShortcodes(":shipit:")).toEqual([{ kind: "shortcode", name: "shipit" }]);
    expect(splitShortcodes(":shipit:")).toEqual([{ kind: "shortcode", name: "shipit" }]);
  });
});

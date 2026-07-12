import { describe, expect, it } from "vitest";
import {
  isReintersectClipboardHtml,
  REI_CLIPBOARD_ORIGIN_ATTRIBUTE,
  REI_CLIPBOARD_ORIGIN_MARKER,
  REI_CLIPBOARD_ORIGIN_VALUE,
} from "./clipboardOrigin";

describe("clipboardOrigin", () => {
  it("serializes the marker from attribute and value", () => {
    expect(REI_CLIPBOARD_ORIGIN_MARKER).toBe(
      `${REI_CLIPBOARD_ORIGIN_ATTRIBUTE}="${REI_CLIPBOARD_ORIGIN_VALUE}"`,
    );
  });

  it("detects the copy interceptor marker", () => {
    expect(isReintersectClipboardHtml('<div data-rei-content="1"><p>hello</p></div>')).toBe(true);
  });

  it("does not treat ProseMirror clipboard annotations as in-app origin", () => {
    // Third-party ProseMirror apps (e.g. Granola) stamp data-pm-slice too.
    expect(isReintersectClipboardHtml('<p data-pm-slice="1 1 []">hello</p>')).toBe(false);
  });

  it("rejects external clipboard HTML", () => {
    expect(
      isReintersectClipboardHtml(
        '<b style="font-weight:normal;" id="docs-internal-guid-abc"><p><span style="font-weight:700;">bold</span></p></b>',
      ),
    ).toBe(false);
    expect(isReintersectClipboardHtml("<p><b>plain</b> html</p>")).toBe(false);
  });

  it("rejects a bare attribute name without the exact marker value", () => {
    expect(isReintersectClipboardHtml('<div data-rei-content="2"><p>x</p></div>')).toBe(false);
  });
});

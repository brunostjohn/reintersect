// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  cleanPastedHTML,
  hasHeadingFontWeightStyle,
  isGoogleDocsClipboardHtml,
  isSlackClipboardHtml,
  isWordClipboardHtml,
  PasteCleanup,
} from "./pasteCleanup";

const REINTERSECT_CANONICAL_HTML =
  '<h2 class="tiptap-heading">Signals</h2><p><strong>External signals</strong></p><ul><li><p>Hiring pace</p></li></ul>';

const GOOGLE_DOCS_HTML =
  '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-x"><h2 dir="ltr"><span style="font-size:17pt;">Title</span></h2><p dir="ltr"><span style="font-weight:700;">External signals</span><span style="font-weight:400;"> rest</span></p></b>';

describe("pasteCleanup detectors", () => {
  it("detects Google Docs clipboard HTML", () => {
    expect(isGoogleDocsClipboardHtml(GOOGLE_DOCS_HTML)).toBe(true);
    expect(isWordClipboardHtml(GOOGLE_DOCS_HTML)).toBe(false);
    expect(isSlackClipboardHtml(GOOGLE_DOCS_HTML)).toBe(false);
    expect(hasHeadingFontWeightStyle(GOOGLE_DOCS_HTML)).toBe(false);
  });

  it("detects Word clipboard HTML via each signature", () => {
    expect(isWordClipboardHtml('<p class="MsoNormal">x</p>')).toBe(true);
    expect(isWordClipboardHtml("<p>x<o:p></o:p></p>")).toBe(true);
    expect(isWordClipboardHtml('<html xmlns:o="urn:schemas-microsoft-com:office:office">')).toBe(
      true,
    );
    expect(isWordClipboardHtml("<!--[if gte mso 9]><![endif]--><p>x</p>")).toBe(true);
  });

  it("detects Slack clipboard HTML", () => {
    expect(isSlackClipboardHtml('<span data-stringify-type="paragraph-break"></span>')).toBe(true);
  });

  it("detects headings carrying inline font-weight (Granola and friends)", () => {
    expect(hasHeadingFontWeightStyle('<h1 style="font-weight:600;">x</h1>')).toBe(true);
    expect(
      hasHeadingFontWeightStyle('<h3 dir="ltr" style="color:red;font-weight:700">x</h3>'),
    ).toBe(true);
    expect(hasHeadingFontWeightStyle('<h2 style="color:red;">x</h2>')).toBe(false);
    expect(hasHeadingFontWeightStyle('<p style="font-weight:600;">x</p>')).toBe(false);
  });

  it("fires no detector for canonical Reintersect HTML", () => {
    expect(isGoogleDocsClipboardHtml(REINTERSECT_CANONICAL_HTML)).toBe(false);
    expect(isWordClipboardHtml(REINTERSECT_CANONICAL_HTML)).toBe(false);
    expect(isSlackClipboardHtml(REINTERSECT_CANONICAL_HTML)).toBe(false);
    expect(hasHeadingFontWeightStyle(REINTERSECT_CANONICAL_HTML)).toBe(false);
  });
});

describe("cleanPastedHTML", () => {
  it("passes canonical Reintersect HTML through byte-identical", () => {
    expect(cleanPastedHTML(REINTERSECT_CANONICAL_HTML)).toBe(REINTERSECT_CANONICAL_HTML);
  });

  it("skips all cleanup for HTML carrying the Reintersect origin marker", () => {
    const html = '<div data-rei-content="1"><p>mentions docs-internal-guid literally</p></div>';
    expect(cleanPastedHTML(html)).toBe(html);
  });

  it("passes our own editor copies through untouched (no external signature)", () => {
    const html = '<p data-pm-slice="1 1 []">hello <strong>world</strong></p>';
    expect(cleanPastedHTML(html)).toBe(html);
  });

  it("still cleans third-party ProseMirror copies carrying data-pm-slice", () => {
    // Granola is TipTap-based: its Cmd+C copies carry data-pm-slice too.
    const output = cleanPastedHTML(
      '<h1 data-pm-slice="1 1 []" style="font-weight:600;">Notes</h1>',
    );
    expect(output).toBe('<h1 data-pm-slice="1 1 []">Notes</h1>');
  });

  it("keeps WebKit-style styled spans intact (headline regression)", () => {
    // WebKit serializes copied bold as styled spans; stock Bold parses font-weight.
    const html =
      '<p><span style="font-weight: 600;">External signals</span><br><span style="color: rgb(20,20,20);">Hiring pace</span></p>';
    expect(cleanPastedHTML(html)).toBe(html);
  });

  it("passes plain fragments through byte-identical", () => {
    expect(cleanPastedHTML("hello <b>world</b>")).toBe("hello <b>world</b>");
  });

  it("unwraps the Google Docs wrapper but keeps styled spans", () => {
    const output = cleanPastedHTML(GOOGLE_DOCS_HTML);
    expect(output).not.toContain("docs-internal-guid");
    expect(output).not.toContain("<meta");
    expect(output).toContain('font-weight:700;">External signals');
    expect(output).toContain("font-weight:400;");
  });

  it("keeps nested spans correctly nested inside a Google Docs wrapper", () => {
    const html =
      '<b id="docs-internal-guid-1" style="font-weight:normal;"><p><span style="font-weight:700;">bold <span style="font-style:italic;">bolditalic</span></span> tail</p></b>';
    const output = cleanPastedHTML(html);
    expect(output).toBe(
      '<p><span style="font-weight:700;">bold <span style="font-style:italic;">bolditalic</span></span> tail</p>',
    );
  });

  it("keeps spans whose text contains newlines", () => {
    const html =
      '<b id="docs-internal-guid-2" style="font-weight:normal;"><p><span style="font-weight:700;">External\nsignals</span></p></b>';
    const output = cleanPastedHTML(html);
    expect(output).toContain('<span style="font-weight:700;">External\nsignals</span>');
  });

  it("converts Slack paragraph-break markers to <br> and keeps other Slack markup", () => {
    const html =
      '<b data-stringify-type="bold">bold</b><span data-stringify-type="paragraph-break"></span>next paragraph';
    const output = cleanPastedHTML(html);
    expect(output).toBe('<b data-stringify-type="bold">bold</b><br>next paragraph');
  });

  it("removes only font-weight from styled headings", () => {
    const html =
      '<h1 style="font-weight:600;">Heading</h1><ul data-tight="true" class="tight"><li><p>item</p></li></ul>';
    const output = cleanPastedHTML(html);
    expect(output).toContain("<h1>Heading</h1>");
    expect(output).toContain('data-tight="true"');
    expect(output).toContain('class="tight"');
  });

  it("keeps other heading style properties when removing font-weight", () => {
    const html = '<h2 style="font-weight:600; color: red;" data-tight="true">Heading</h2>';
    const output = cleanPastedHTML(html);
    expect(output).not.toContain("font-weight");
    expect(output).toContain("color: red");
  });

  it("cleans Word markup without touching content or Mso classes", () => {
    const html =
      '<p class="MsoNormal">Hello<o:p></o:p></p><!--[if !supportLists]--><span style="mso-list:Ignore">·<span> </span></span><!--[endif]--><p class="MsoListParagraph">Item one</p>';
    const output = cleanPastedHTML(html);
    expect(output).not.toContain("<o:p>");
    expect(output).not.toContain("mso-list");
    expect(output).not.toContain("<!--");
    expect(output).toContain('class="MsoNormal"');
    expect(output).toContain("Hello");
    expect(output).toContain("Item one");
  });

  it("preserves mention and emoji attributes inside detected payloads", () => {
    const html =
      '<p class="MsoNormal"><span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="user">@Ada</span> <span data-type="emoji" data-name="smile">😄</span></p>';
    const output = cleanPastedHTML(html);
    expect(output).toContain(
      '<span data-type="mention" data-id="u1" data-text="Ada" data-mention-type="user">@Ada</span>',
    );
    expect(output).toContain('<span data-type="emoji" data-name="smile">😄</span>');
  });

  it("preserves custom emoji attributes inside detected payloads", () => {
    const html =
      '<p class="MsoNormal"><span data-type="customEmoji" data-id="emoji-1" data-name="party">:party:</span></p>';
    const output = cleanPastedHTML(html);
    expect(output).toContain(
      '<span data-type="customEmoji" data-id="emoji-1" data-name="party">:party:</span>',
    );
  });

  it("preserves file placeholder elements inside detected payloads", () => {
    const html =
      '<p class="MsoNormal">doc:</p><file-placeholder data-id="f1" data-title="Doc" data-type="application/pdf" data-size="10"></file-placeholder>';
    const output = cleanPastedHTML(html);
    expect(output).toContain(
      '<file-placeholder data-id="f1" data-title="Doc" data-type="application/pdf" data-size="10">',
    );
  });

  it("leaves reference block subtrees untouched inside detected payloads", () => {
    const block =
      '<div data-type="referenceBlock" data-provider="github" data-url="https://github.com/acme/repo"><span data-stringify-type="paragraph-break"></span></div>';
    const output = cleanPastedHTML(
      `<p>Before<span data-stringify-type="paragraph-break"></span>after</p>${block}`,
    );

    expect(output).toContain(block);
    expect(output).toContain("Before<br>after");
  });
});

describe("PasteCleanup extension", () => {
  it("delegates transformPastedHTML to cleanPastedHTML", () => {
    expect(PasteCleanup.name).toBe("pasteCleanup");
    const transform = PasteCleanup.config.transformPastedHTML;
    expect(typeof transform).toBe("function");
    // biome-ignore lint/style/noNonNullAssertion: asserted above
    expect(transform!.call(undefined as never, GOOGLE_DOCS_HTML)).toBe(
      cleanPastedHTML(GOOGLE_DOCS_HTML),
    );
  });
});

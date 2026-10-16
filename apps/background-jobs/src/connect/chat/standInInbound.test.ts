import { describe, expect, it } from "@effect/vitest";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import {
  fileLine,
  isFileLine,
  keptOnEdit,
  noticeLine,
  pendingFileLine,
  withStagedFiles,
} from "#connect/chat/standInInbound";

const ORIGIN_URL = "https://acme.slack.com/archives/C123/p1790000000000100";
const OTHER_URL = "https://acme.slack.com/archives/C123/p1790000060000100";

const link = (href: string) => [{ type: "link", attrs: { href } }];

const upload = { type: "file", attrs: { id: "upload-1", title: "plan.pdf" } };

const text = (value: string) => paragraphNode([textNode(value)]);

const uncopied = fileLine(
  "plan.pdf couldn't be copied. Open it in Slack.",
  Option.some(ORIGIN_URL),
);

const standIn = noticeLine({
  sentence: "A Slack message Reintersect can't show.",
  action: "Open it in Slack.",
  href: Option.some(ORIGIN_URL),
});

describe("the two line shapes", () => {
  it("links the whole sentence of a file line to the original message", () => {
    expect(uncopied).toEqual(
      paragraphNode([textNode("plan.pdf couldn't be copied. Open it in Slack.", link(ORIGIN_URL))]),
    );
  });

  it("links only the action of a notice, so it never reads as a file line", () => {
    expect(standIn).toEqual(
      paragraphNode([
        textNode("A Slack message Reintersect can't show. "),
        textNode("Open it in Slack.", link(ORIGIN_URL)),
      ]),
    );
    expect(isFileLine(standIn, ORIGIN_URL)).toBe(false);
  });

  it("leaves both shapes as plain text when the original has no link", () => {
    expect(fileLine("plan.pdf couldn't be copied. Open it in Slack.", Option.none())).toEqual(
      text("plan.pdf couldn't be copied. Open it in Slack."),
    );
    expect(
      noticeLine({
        sentence: "A Slack message Reintersect can't show.",
        action: "Open it in Slack.",
        href: Option.none(),
      }),
    ).toEqual(text("A Slack message Reintersect can't show."));
  });

  it("recognises a file line only by the link to its own message", () => {
    expect(isFileLine(uncopied, ORIGIN_URL)).toBe(true);
    expect(isFileLine(uncopied, OTHER_URL)).toBe(false);
    expect(isFileLine(text("plan.pdf couldn't be copied."), ORIGIN_URL)).toBe(false);
    expect(
      isFileLine(paragraphNode([textNode("See "), textNode("this", link(ORIGIN_URL))]), ORIGIN_URL),
    ).toBe(false);
  });
});

describe("keptOnEdit", () => {
  it("keeps uploaded images but replaces remote previews with the current conversion", () => {
    const image = { type: "image", attrs: { id: "upload-2", src: "upload-2" } };
    const preview = { type: "image", attrs: { src: "https://example.com/old.gif" } };

    expect(keptOnEdit(documentNode([image, preview]), Option.none())).toEqual([image]);
  });

  it("keeps copied files and file lines and drops the old text", () => {
    const current = documentNode([text("Shipping on Thursday."), upload, uncopied]);

    expect(keptOnEdit(current, Option.some(ORIGIN_URL))).toEqual([upload, uncopied]);
  });

  it("drops a notice from the last version, so it is written again only if it still holds", () => {
    expect(keptOnEdit(documentNode([standIn]), Option.some(ORIGIN_URL))).toEqual([]);
  });

  it("keeps nothing that links some other message", () => {
    expect(keptOnEdit(documentNode([uncopied]), Option.some(OTHER_URL))).toEqual([]);
  });

  it("cannot tell a file line apart without the link to the original", () => {
    const unlinked = fileLine("plan.pdf couldn't be copied. Open it in Slack.", Option.none());
    const current = documentNode([text("Shipping on Thursday."), upload, unlinked]);

    expect(keptOnEdit(current, Option.none())).toEqual([upload]);
  });
});

describe("the text first, files after seam", () => {
  const pending = (name: string) =>
    pendingFileLine({ provider: "slack", name, href: Option.some(ORIGIN_URL) });

  it("writes a pending line that an edit keeps like any other file line", () => {
    expect(pending("plan.pdf")).toEqual(
      paragraphNode([textNode("plan.pdf is still copying from Slack.", link(ORIGIN_URL))]),
    );
    expect(pendingFileLine({ provider: "discord", name: "clip.mov", href: Option.none() })).toEqual(
      text("clip.mov is still copying from Discord."),
    );
    expect(isFileLine(pending("plan.pdf"), ORIGIN_URL)).toBe(true);
  });

  it("swaps each pending line for its staged node and leaves the rest in place", () => {
    const image = { type: "image", attrs: { id: "upload-2", src: "upload-2" } };
    const document = documentNode([
      text("Two files for the review."),
      pending("plan.pdf"),
      pending("mock.png"),
    ]);

    expect(
      withStagedFiles({
        provider: "slack",
        document,
        staged: [
          { name: "mock.png", node: image },
          { name: "plan.pdf", node: upload },
        ],
      }),
    ).toEqual(documentNode([text("Two files for the review."), upload, image]));
  });

  it("gives two files with one name a line each, in the order they were staged", () => {
    const first = { type: "file", attrs: { id: "upload-3", title: "notes.txt" } };
    const second = { type: "file", attrs: { id: "upload-4", title: "notes.txt" } };
    const document = documentNode([pending("notes.txt"), pending("notes.txt")]);

    expect(
      withStagedFiles({
        provider: "slack",
        document,
        staged: [
          { name: "notes.txt", node: first },
          { name: "notes.txt", node: second },
        ],
      }),
    ).toEqual(documentNode([first, second]));
  });

  it("leaves a pending line whose file has not been staged yet", () => {
    const document = documentNode([pending("plan.pdf"), pending("mock.png")]);

    expect(
      withStagedFiles({
        provider: "slack",
        document,
        staged: [{ name: "plan.pdf", node: uncopied }],
      }),
    ).toEqual(documentNode([uncopied, pending("mock.png")]));
  });
});

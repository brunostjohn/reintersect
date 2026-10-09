import { describe, expect, it } from "@effect/vitest";
import { markdownEmojiNames, markdownFileIds, markdownMentions } from "./chatMedia";

const MARKDOWN = [
  'Here is the chart <Image assetId="file-image" title="chart.png" alt="Chart" />.',
  '<Image src="https://images.example.com/desk.jpg" alt="Desk" />',
  '<Video start={83} assetId="file-video" />',
  '<FileGallery>\n<FileDownload attachmentId="file-report" label="Report" />\n</FileGallery>',
  'Ask <Mention type="person" id="member-1" /> in <Mention id="circle-1" type="circle" />,',
  'see <Mention type="conversation" id="post-1" />, <Mention type="circle" slug="design" />',
  'and <Mention type="team" id="x" />. Shipped :partyparrot: with :+1: and :x:',
].join("\n");

describe("chat markdown scans", () => {
  it("finds workspace files referenced by Image, Video and FileDownload", () => {
    expect(markdownFileIds(MARKDOWN)).toEqual(["file-image", "file-video", "file-report"]);
  });

  it("finds mentions with a known type and an id, in any attribute order", () => {
    expect(markdownMentions(MARKDOWN)).toEqual([
      { type: "person", id: "member-1" },
      { type: "circle", id: "circle-1" },
      { type: "conversation", id: "post-1" },
    ]);
  });

  it("finds custom emoji shortcodes", () => {
    expect(markdownEmojiNames(MARKDOWN)).toEqual(["partyparrot", "+1"]);
  });
});

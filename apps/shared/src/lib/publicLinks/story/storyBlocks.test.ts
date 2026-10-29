import type { PublicStoryBlockWire, PublicStoryFilesWire } from "./types";
import { PUBLIC_STORY_QUOTE_NODE } from "@reintersect/effect/types/publicLink";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { PUBLIC_STORY_STORY_FIXTURES } from "$lib/publicLinks/publicStoryStoryFixture";
import { storyEntries } from "./storyBlocks";
import { storyProseParts } from "./storyProse";

const { story, runDropped, media, callQuotes, empty } = PUBLIC_STORY_STORY_FIXTURES;

const FILES: PublicStoryFilesWire = story.payload.resources.files;

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (value: string) => ({ type: "paragraph", content: [text(value)] });

const proseBlock = (
  id: string,
  node: Record<string, unknown>,
  region: PublicStoryBlockWire["region"] = "body",
) =>
  ({
    _tag: "prose",
    id,
    region,
    machine: false,
    content: { type: "doc", content: [node] },
  }) satisfies PublicStoryBlockWire;

const QUOTE_ATTRS = { kind: "message", author: null, place: null, at: null } as const;

const GONE_IMAGE = { type: "image", attrs: { id: "filegone", src: "filegone" } };

const EMPTIED_QUOTE = { type: PUBLIC_STORY_QUOTE_NODE, attrs: QUOTE_ATTRS, content: [] };

const GONE_QUOTE = { type: PUBLIC_STORY_QUOTE_NODE, attrs: QUOTE_ATTRS, content: [GONE_IMAGE] };

const doc = (...content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "doc",
  content,
});

const headings = (blocks: ReadonlyArray<PublicStoryBlockWire>) =>
  Array.filterMap(storyEntries({ blocks, files: FILES }), ({ key, heading }) =>
    Option.map(Option.fromNullable(heading), (region) => [key, region] as const),
  );

describe("storyEntries", () => {
  it("heads the first shown block of Now and History and nothing else", () => {
    expect(headings(story.payload.blocks)).toEqual([
      ["block_now_beta", "now"],
      ["block_history_moved", "history"],
    ]);
  });

  it("keeps the Now heading when the run and the quote that cited it are gone", () => {
    const entries = storyEntries({ blocks: runDropped.payload.blocks, files: FILES });

    expect(Array.map(entries, ({ shown }) => shown._tag)).not.toContain("messageRun");
    expect(Array.findFirst(entries, ({ heading }) => heading === "now")).toMatchObject({
      _tag: "Some",
      value: { key: "block_now_beta" },
    });
  });

  it("moves a heading to the next shown block when the region's first block drops", () => {
    const gone = proseBlock(
      "block_gone",
      { type: "image", attrs: { id: "filegone", src: "filegone" } },
      "now",
    );
    const kept = proseBlock("block_kept", paragraph("Still here."), "now");

    expect(headings([gone, kept])).toEqual([["block_kept", "now"]]);
  });

  it("drops emptied runs, lists and paragraphs", () => {
    const blocks = [
      proseBlock("blank", { type: "paragraph" }),
      {
        _tag: "prose",
        id: "emptied",
        region: "body",
        machine: true,
        content: { type: "doc", content: [] },
      },
      { _tag: "messageRun", id: "run", region: "body", circle: null, messages: [] },
      { _tag: "conversations", id: "conversations", region: "live", items: [] },
      { _tag: "decisions", id: "decisions", region: "live", items: [] },
    ] satisfies ReadonlyArray<PublicStoryBlockWire>;

    expect(storyEntries({ blocks, files: FILES })).toEqual([]);
    expect(storyEntries({ blocks: empty.payload.blocks, files: FILES })).toEqual([]);
  });

  it.each([
    ["emptied", EMPTIED_QUOTE],
    ["whose file is gone", GONE_QUOTE],
  ])("keeps a person's paragraphs beside a quote %s and drops only the quote", (_, quote) => {
    const beside = {
      _tag: "prose",
      id: "block_beside",
      region: "body",
      machine: false,
      content: doc(paragraph("Beta goes out Friday."), quote, paragraph("Store review after.")),
    } satisfies PublicStoryBlockWire;
    const entries = storyEntries({ blocks: [beside], files: FILES });

    expect(Array.map(entries, ({ key }) => key)).toEqual(["block_beside"]);
    expect(
      Array.flatMap(entries, ({ shown }) => (shown._tag === "prose" ? shown.parts : [])),
    ).toEqual([
      {
        _tag: "document",
        key: "block_beside:0",
        content: doc(paragraph("Beta goes out Friday."), paragraph("Store review after.")),
      },
    ]);
  });

  it("packs prose like one document and opens sections around lists", () => {
    const spaces = Array.map(
      storyEntries({ blocks: story.payload.blocks, files: FILES }),
      ({ key, space }) => [key, space] as const,
    );

    expect(spaces).toEqual([
      ["block_now_beta", "first"],
      ["block_now_scope", "paragraph"],
      ["block_heading", "block"],
      ["block_moved", "paragraph"],
      ["block_quote_ines", "loose"],
      ["block_run_beta", "block"],
      ["block_scope", "block"],
      ["block_screens_note", "loose"],
      ["block_screens", "loose"],
      ["block_run_listing", "block"],
      ["block_quote_call", "block"],
      ["block_live_conversations", "section"],
      ["block_live_decisions", "section"],
      ["block_history_moved", "section"],
      ["block_history_stack", "paragraph"],
    ]);
  });
});

describe("storyProseParts", () => {
  it("leaves out an image, file or video whose file is gone and keeps the rest", () => {
    const entries = storyEntries({ blocks: media.payload.blocks, files: FILES });

    expect(Array.map(entries, ({ key }) => key)).toEqual([
      "block_media_intro",
      "block_media_video",
      "block_media_file",
      "block_screens",
      "block_run_beta",
    ]);
  });

  it("keeps an external image that has no file id", () => {
    const external = proseBlock("block_gif", {
      type: "image",
      attrs: { src: "https://media.example.com/party.gif" },
    });

    expect(storyProseParts({ block: external, files: {} })).toHaveLength(1);
  });

  it("splits a quote into its own part with its source", () => {
    const parts = Array.flatMap(Array.take(callQuotes.payload.blocks, 1), (block) =>
      storyProseParts({ block, files: FILES }),
    );

    expect(parts).toMatchObject([
      { _tag: "quote", attrs: { kind: "call", author: null, place: null } },
    ]);
  });

  it("turns a quote nested in a list into the words it quoted", () => {
    const nested = proseBlock("block_nested", {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: PUBLIC_STORY_QUOTE_NODE,
              attrs: QUOTE_ATTRS,
              content: [paragraph("Ship it on the 30th.")],
            },
          ],
        },
      ],
    });
    const [part] = storyProseParts({ block: nested, files: FILES });

    expect(part).toMatchObject({
      _tag: "document",
      content: {
        type: "doc",
        content: [
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [{ type: "blockquote", content: [paragraph("Ship it on the 30th.")] }],
              },
            ],
          },
        ],
      },
    });
  });

  it("drops a quote whose words are all gone", () => {
    const hollow = proseBlock("block_hollow", GONE_QUOTE);

    expect(storyProseParts({ block: hollow, files: FILES })).toEqual([]);
  });

  it("drops a nested quote whose words are all gone and keeps the item around it", () => {
    const list = (...content: ReadonlyArray<Record<string, unknown>>) => ({
      type: "bulletList",
      content: [{ type: "listItem", content }],
    });
    const nested = proseBlock("block_nested_gone", list(paragraph("Ship the beta."), GONE_QUOTE));
    const emptied = proseBlock(
      "block_nested_emptied",
      list(paragraph("Ship the beta."), EMPTIED_QUOTE),
    );

    expect(storyProseParts({ block: nested, files: FILES })).toEqual([
      {
        _tag: "document",
        key: "block_nested_gone:0",
        content: doc(list(paragraph("Ship the beta."))),
      },
    ]);
    expect(storyProseParts({ block: emptied, files: FILES })).toMatchObject([
      { _tag: "document", content: doc(list(paragraph("Ship the beta."))) },
    ]);
  });

  it("drops a list a gone quote leaves empty and keeps a table cell it empties", () => {
    const hollowList = proseBlock("block_hollow_list", {
      type: "bulletList",
      content: [{ type: "listItem", content: [GONE_QUOTE] }],
    });
    const tableWith = (first: Record<string, unknown>) => ({
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableCell", content: [first] },
            { type: "tableCell", content: [paragraph("Beta")] },
          ],
        },
      ],
    });
    const table = proseBlock("block_table", tableWith(GONE_QUOTE));

    expect(storyProseParts({ block: hollowList, files: FILES })).toEqual([]);
    expect(storyProseParts({ block: table, files: FILES })).toEqual([
      { _tag: "document", key: "block_table:0", content: doc(tableWith({ type: "paragraph" })) },
    ]);
  });
});

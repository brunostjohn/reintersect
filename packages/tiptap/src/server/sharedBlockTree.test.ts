import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { blockTreeAssetIds, rehostBlockTree, sharedBlockTree } from "./sharedBlockTree.ts";

const text = (value: string) => ({ type: "text", text: value });

const TREE = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Ship web?" },
  content: [
    {
      type: "uiText",
      content: [
        text("Raised in "),
        {
          type: "mention",
          attrs: {
            itemType: "post",
            id: "post_secret",
            text: "Acquisitions",
            emoji: null,
            contextLabel: null,
          },
        },
      ],
    },
    {
      type: "uiChoiceGroup",
      attrs: {
        input: "vote",
        label: "Vote",
        appearance: "list",
        scope: "viewer",
        results: "host",
        onChange: { ref: "a2" },
      },
      content: [{ type: "uiChoice", attrs: { value: "go", label: "Go" } }],
    },
    {
      type: "uiImage",
      attrs: { assetId: "asset_chart", alt: "Error rate", aspect: "16:9", size: "md" },
    },
    {
      type: "uiImage",
      attrs: { assetId: "asset_logo", decorative: true, aspect: "1:1", size: "thumb" },
    },
    {
      type: "uiText",
      content: [{ type: "uiPerson", attrs: { name: "Ada", avatarAssetId: "asset_ada" } }],
    },
    { type: "uiAudienceSlot", attrs: { slot: "slot_0" } },
    {
      type: "uiStack",
      attrs: { audience: { kind: "creator" } },
      content: [{ type: "uiText", content: [text("Visible")] }],
    },
    {
      type: "uiTable",
      attrs: {
        label: "Builds",
        columns: [{ key: "name", label: "Build", kind: "text" }],
        rows: [
          {
            key: "r1",
            cells: { name: "web" },
            menu: [{ itemType: "action", label: "Retry", action: { ref: "a1" } }],
          },
        ],
      },
    },
    {
      type: "uiActions",
      content: [
        {
          type: "uiButton",
          attrs: { buttonType: "action", label: "Promote", action: { ref: "a0" } },
        },
        {
          type: "uiButton",
          attrs: { buttonType: "link", label: "Open", href: "https://vercel.com" },
        },
      ],
    },
  ],
};

const shared = () => Option.getOrThrow(sharedBlockTree({ teamId: "team_host", tree: TREE }));

describe("sharedBlockTree", () => {
  it("drops audience slots, action refs and row menus but keeps what anyone may see", () => {
    const json = JSON.stringify(shared());

    expect(json).not.toContain("uiAudienceSlot");
    expect(json).not.toMatch(/"ref"/u);
    expect(json).not.toContain('"menu"');
    expect(json).not.toContain("audience");
    expect(json).toContain("Visible");
    expect(json).toContain("Promote");
    expect(json).toContain("https://vercel.com");
  });

  it("turns a mention into neutral text and keeps the envelope", () => {
    const root = shared();

    expect(root.attrs).toStrictEqual({ catalog: 1, summary: "Ship web?" });
    expect(JSON.stringify(root)).not.toContain("post_secret");
    expect(JSON.stringify(root)).not.toContain("Acquisitions");
    expect(JSON.stringify(root)).toContain("a conversation");
  });

  it("returns nothing for a tree that is not an object", () => {
    expect(sharedBlockTree({ teamId: null, tree: "uiBlock" })).toStrictEqual(Option.none());
  });
});

describe("block tree assets", () => {
  it("collects image and avatar asset ids once", () => {
    expect(blockTreeAssetIds(TREE)).toStrictEqual(["asset_chart", "asset_logo", "asset_ada"]);
  });

  it("points assets at their copies and falls back to alt text for the rest", () => {
    const rehosted = rehostBlockTree({
      tree: shared(),
      assetOf: (assetId) =>
        assetId === "asset_ada" ? Option.some("copy_ada") : Option.none<string>(),
    });
    const json = JSON.stringify(rehosted);

    expect(json).toContain("copy_ada");
    expect(json).not.toContain("asset_chart");
    expect(json).not.toContain("asset_logo");
    expect(json).not.toContain("uiImage");
    expect(rehosted.content).toContainEqual({
      type: "uiText",
      attrs: { muted: true },
      content: [text("Error rate")],
    });
  });

  it("drops an avatar whose image has no copy", () => {
    const rehosted = rehostBlockTree({
      tree: {
        type: "uiBlock",
        content: [{ type: "uiPerson", attrs: { name: "Ada", avatarAssetId: "a" } }],
      },
      assetOf: () => Option.none(),
    });

    expect(rehosted.content).toStrictEqual([{ type: "uiPerson", attrs: { name: "Ada" } }]);
  });
});

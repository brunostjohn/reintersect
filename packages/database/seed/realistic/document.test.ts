import { describe, expect, it } from "vitest";
import { chatDocument } from "./document";

const PEOPLE = [
  { memberId: "member-bruno", firstName: "Bruno" },
  { memberId: "member-ada", firstName: "Ada" },
];

describe("chatDocument", () => {
  it("turns mentions into mention nodes with the editor's attrs", () => {
    const document = chatDocument({
      text: "@Bruno can you look? cc @Reintersect",
      people: PEOPLE,
      uploads: [],
    });

    expect(document.content?.[0]?.content).toEqual([
      {
        type: "mention",
        attrs: {
          itemType: "person",
          id: "member-bruno",
          text: "Bruno",
          emoji: null,
          contextLabel: null,
        },
      },
      { type: "text", text: " can you look? cc " },
      {
        type: "mention",
        attrs: {
          itemType: "reintersect",
          id: "reintersect",
          text: "Reintersect",
          emoji: null,
          contextLabel: null,
        },
      },
    ]);
  });

  it("leaves unknown handles as text", () => {
    expect(
      chatDocument({ text: "@Zed hi", people: PEOPLE, uploads: [] }).content?.[0]?.content,
    ).toEqual([
      { type: "text", text: "@Zed" },
      { type: "text", text: " hi" },
    ]);
  });

  it("renders references as external references and links", () => {
    const document = chatDocument({
      text: "fix [ref:github:pr:2140]\nsee [ref:linear:REI-452] and [ref:url:https://example.com/docs/a]",
      people: PEOPLE,
      uploads: [],
    });

    expect(document.content?.[0]?.content?.[1]).toEqual({
      type: "externalReference",
      attrs: {
        provider: "github",
        identifier: "acme/launch#2140",
        url: "https://github.com/acme/launch/pull/2140",
        title: null,
      },
    });
    expect(document.content?.[1]?.content?.[1]?.attrs?.identifier).toBe("REI-452");
    expect(document.content?.[1]?.content?.[3]).toEqual({
      type: "text",
      text: "https://example.com/docs/a",
      marks: [{ type: "link", attrs: { href: "https://example.com/docs/a" } }],
    });
  });

  it("appends uploads after the text and never returns an empty document", () => {
    const document = chatDocument({
      text: "",
      people: PEOPLE,
      uploads: [
        {
          id: "upload-1",
          kind: "image",
          url: "https://picsum.photos/seed/upload-1/1200/675",
          fileName: "shot.png",
          mimeType: "image/png",
          fileSize: 1000,
          width: 1200,
          height: 675,
        },
      ],
    });

    expect(document.content).toHaveLength(1);
    expect(document.content?.[0]?.type).toBe("image");
    expect(chatDocument({ text: "", people: PEOPLE, uploads: [] }).content).toEqual([
      { type: "paragraph", content: [] },
    ]);
  });
});

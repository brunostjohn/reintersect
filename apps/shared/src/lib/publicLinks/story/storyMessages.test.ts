import { MARA } from "@reintersect/connect-svelte/fixtures";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { storyRunRows } from "./storyMessages";

type Node = Record<string, unknown>;

const GIF = { type: "image", attrs: { src: "https://media.example.com/party.gif" } };

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (...content: ReadonlyArray<Node>) => ({ type: "paragraph", content });

const gifOf = (...content: ReadonlyArray<Node>) =>
  Array.map(
    storyRunRows([
      {
        id: "message_gif",
        author: MARA,
        createdAt: "2026-10-21T15:12:00.000Z",
        content: { type: "doc", content },
        fileIds: [],
      },
    ]),
    ({ message }) => message.gif,
  );

describe("storyRunRows", () => {
  it("knows a GIF message from text or an uploaded image, like a chat link", () => {
    expect(gifOf(GIF)).toEqual([true]);
    expect(gifOf(paragraph(), GIF)).toEqual([true]);
    expect(gifOf(paragraph(text("lol")), GIF)).toEqual([false]);
    expect(gifOf(GIF, GIF)).toEqual([false]);
    expect(gifOf({ type: "image", attrs: { id: "file_image", src: "file_image" } })).toEqual([
      false,
    ]);
    expect(gifOf(paragraph(text("Build 214 is up on TestFlight.")))).toEqual([false]);
  });
});

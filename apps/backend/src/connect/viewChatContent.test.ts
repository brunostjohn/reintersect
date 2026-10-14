import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
  clipText,
  isGifDocument,
  renderableDocument,
  viewText,
  withoutUploads,
} from "./viewChatContent";

const text = (value: string) => ({ type: "text", text: value });

const paragraph = (...content: ReadonlyArray<object>) => ({
  type: "paragraph",
  content: [...content],
});

const documentOf = (...content: ReadonlyArray<object>) => ({ type: "doc", content: [...content] });

const upload = (type: "image" | "file" | "video", id: string) => ({ type, attrs: { id } });

const remoteImage = { type: "image", attrs: { src: "https://media.example/party.gif" } };

describe("connect viewer chat content", () => {
  it("moves uploads out of the body and keeps everything else in place", () => {
    const document = documentOf(
      paragraph(text("The brief")),
      upload("file", "file_1"),
      upload("image", "image_1"),
      upload("video", "video_1"),
      remoteImage,
      { type: "blockquote", content: [paragraph(text("Quoted")), upload("image", "image_2")] },
    );

    expect(withoutUploads(document)).toStrictEqual(
      documentOf(paragraph(text("The brief")), remoteImage, {
        type: "blockquote",
        content: [paragraph(text("Quoted"))],
      }),
    );
  });

  it("treats a lone remote image as a GIF and nothing else", () => {
    expect(isGifDocument(documentOf(remoteImage))).toBe(true);
    expect(isGifDocument(documentOf({ type: "paragraph" }, remoteImage))).toBe(true);
    expect(isGifDocument(documentOf(upload("image", "image_1")))).toBe(false);
    expect(isGifDocument(documentOf(paragraph(text("Look")), remoteImage))).toBe(false);
    expect(isGifDocument(documentOf(remoteImage, remoteImage))).toBe(false);
    expect(isGifDocument(documentOf())).toBe(false);
  });

  it("keeps a sentence whole when the text has to be cut", () => {
    const long = "We agreed to launch on Thursday. Pricing stays at forty a seat for now.";

    expect(clipText("Short enough", 140)).toBe("Short enough");
    expect(clipText(long, 50)).toBe("We agreed to launch on Thursday.");
    expect(clipText("One long run of words that never finds a full stop anywhere", 30)).toBe(
      "One long run of words that…",
    );
    expect(clipText("Supercalifragilisticexpialidocious", 10)).toBe("Supercalif…");
  });

  it("reads a snippet from the words only, never from an upload", () => {
    const document = documentOf(
      paragraph(text("See the attached brief")),
      upload("file", "file_1"),
    );

    expect(viewText({ document, maxLength: 140 })).toBe("See the attached brief");
    expect(viewText({ document: documentOf(upload("file", "file_1")), maxLength: 140 })).toBe("");
  });

  it.effect("passes a document the viewer can render through untouched", () =>
    Effect.gen(function* () {
      const document = documentOf(paragraph(text("Plain and simple")));

      expect(yield* renderableDocument(document)).toStrictEqual(document);
    }),
  );

  it.effect("falls back to the words and the uploads for a document it cannot render", () =>
    Effect.gen(function* () {
      const broken = documentOf(
        { type: "notARealBlock", content: [text("Still readable")] },
        upload("file", "file_1"),
      );

      expect(yield* renderableDocument(broken)).toStrictEqual(
        documentOf(paragraph(text("Still readable")), upload("file", "file_1")),
      );
    }),
  );
});

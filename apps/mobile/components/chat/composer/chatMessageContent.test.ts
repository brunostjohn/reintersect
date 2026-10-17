/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ChatReplyTarget } from "@/components/chat/model/surface";
import type { KlipyGif } from "@/lib/gifs/types";
import type { ChatComposerAttachment } from "./chatAttachmentQueue";
import { draftSendInput, gifSendInput, hasMessageContent, withUploads } from "./chatMessageContent";
import { fileUploadNode, imageUploadNode, NO_FILE_DETAILS } from "./chatUploadNodes";

const CREATED_AT = 1_800_000_000_000;

const body = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Here are the shots" }] }],
};

const replyTo: ChatReplyTarget = {
  kind: "message",
  messageId: "message-1",
  streamEntryId: "entry-1",
  author: {
    actorId: "actor-ada",
    name: "Ada Lovelace",
    shortName: "Ada",
    isViewer: false,
    identity: {
      kind: "member",
      id: "member-ada",
      name: "Ada Lovelace",
      subtitle: null,
      avatarId: "member-ada",
      user: null,
      href: "/people/member-ada",
    },
  },
  snippet: "Can someone share the photos?",
  attachmentCount: 0,
};

const photo = imageUploadNode({
  id: "upload-photo",
  fileName: "IMG_0001.jpg",
  mimeType: "image/jpeg",
  fileSize: 2048,
});

const report = fileUploadNode(
  { id: "upload-report", fileName: "Report.pdf", mimeType: "application/pdf", fileSize: 4096 },
  NO_FILE_DETAILS,
);

const attachment = (
  localId: string,
  overrides: Partial<ChatComposerAttachment>,
): ChatComposerAttachment => ({
  localId,
  kind: "file",
  uri: `file:///${localId}`,
  fileName: localId,
  mimeType: "application/octet-stream",
  fileSize: 1,
  status: "uploaded",
  ...overrides,
});

const gif = {
  id: 7,
  slug: "party-parrot",
  title: "Party parrot",
  type: "gif",
  file: {
    hd: { gif: { url: "https://static1.klipy.com/hd.gif", width: 480, height: 360 } },
    sm: { gif: { url: "https://static1.klipy.com/sm.gif", width: 240, height: 180 } },
  },
} satisfies KlipyGif;

describe("draftSendInput", () => {
  it("appends the uploads after the text, in tray order, and keeps the reply target", () => {
    const input = draftSendInput({
      id: "message-new",
      body,
      attachments: [
        attachment("photo", { kind: "image", node: photo }),
        attachment("report", { node: report }),
      ],
      createdAt: CREATED_AT,
      replyTo,
    });

    expect(input).toEqual({
      id: "message-new",
      content: { type: "doc", content: [...body.content, photo, report] },
      createdAt: CREATED_AT,
      replyTo,
    });
  });

  it("sends attachments alone when there is no text", () => {
    const input = draftSendInput({
      id: "message-new",
      body: { type: "doc", content: [] },
      attachments: [attachment("photo", { kind: "image", node: photo })],
      createdAt: CREATED_AT,
      replyTo: null,
    });

    expect(input.content).toEqual({ type: "doc", content: [photo] });
    expect(input.replyTo).toBeNull();
  });

  it("leaves out attachments that never finished uploading", () => {
    const input = draftSendInput({
      id: "message-new",
      body,
      attachments: [attachment("failed", { status: "failed" })],
      createdAt: CREATED_AT,
      replyTo: null,
    });

    expect(input.content.content).toEqual(body.content);
  });
});

describe("gifSendInput", () => {
  it("sends a GIF as its own image message, keeping the reply target", () => {
    expect(gifSendInput({ id: "gif-1", gif, createdAt: CREATED_AT, replyTo })).toEqual({
      id: "gif-1",
      content: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: { src: "https://static1.klipy.com/hd.gif", alt: "Party parrot" },
          },
        ],
      },
      createdAt: CREATED_AT,
      replyTo,
    });
  });
});

describe("withUploads and hasMessageContent", () => {
  it("turns an empty body with uploads into a doc", () => {
    expect(withUploads({}, [photo])).toEqual({ type: "doc", content: [photo] });
  });

  it("treats a trimmed body with no blocks as empty", () => {
    expect(hasMessageContent({ type: "doc", content: [] })).toBe(false);
    expect(hasMessageContent(body)).toBe(true);
  });
});

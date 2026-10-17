import type { JSONContent } from "@tiptap/core";
import type { ChatReplyTarget } from "@/components/chat/model/surface";
import type { KlipyGif } from "@/lib/gifs/types";
import type { ChatComposerAttachment } from "./chatAttachmentQueue";
import { draftUploadNodes } from "./chatAttachmentQueue";

export const withUploads = (body: JSONContent, uploads: ReadonlyArray<JSONContent>) => ({
  ...body,
  type: "doc",
  content: [...(body.content ?? []), ...uploads],
});

export const gifMessageContent = (gif: KlipyGif) => ({
  type: "doc",
  content: [{ type: "image", attrs: { src: gif.file.hd.gif.url, alt: gif.title } }],
});

export const hasMessageContent = (content: JSONContent) => (content.content?.length ?? 0) > 0;

interface SendInputBase {
  readonly id: string;
  readonly createdAt: number;
  readonly replyTo: ChatReplyTarget | null;
}

export interface DraftSendInputOptions extends SendInputBase {
  readonly body: JSONContent;
  readonly attachments: ReadonlyArray<ChatComposerAttachment>;
}

export interface GifSendInputOptions extends SendInputBase {
  readonly gif: KlipyGif;
}

export const draftSendInput = ({
  id,
  body,
  attachments,
  createdAt,
  replyTo,
}: DraftSendInputOptions) => ({
  id,
  content: withUploads(body, draftUploadNodes(attachments)),
  createdAt,
  replyTo,
});

export const gifSendInput = ({ id, gif, createdAt, replyTo }: GifSendInputOptions) => ({
  id,
  content: gifMessageContent(gif),
  createdAt,
  replyTo,
});

import type { AttachmentTrayItem, MessageAttachmentView } from "@/components/chat/model/types";

type ViewOverrides = Partial<MessageAttachmentView> & Pick<MessageAttachmentView, "fileUploadId">;

export const trayView = (overrides: ViewOverrides): MessageAttachmentView => ({
  fileName: `${overrides.fileUploadId}.bin`,
  mimeType: "application/octet-stream",
  fileSize: 2048,
  downloadable: true,
  ...overrides,
});

export const photoItem = (fileUploadId: string): AttachmentTrayItem => ({
  kind: "media",
  view: trayView({
    fileUploadId,
    fileName: `${fileUploadId}.jpg`,
    mimeType: "image/jpeg",
    width: 1200,
    height: 900,
    blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  }),
});

export const videoItem = (fileUploadId: string): AttachmentTrayItem => ({
  kind: "media",
  view: trayView({
    fileUploadId,
    fileName: `${fileUploadId}.mp4`,
    mimeType: "video/mp4",
    width: 1920,
    height: 1080,
  }),
});

export const fileItem = (view: ViewOverrides): AttachmentTrayItem => ({
  kind: "file",
  view: trayView(view),
});

export const docItem = (view: ViewOverrides, excerpt: string | null): AttachmentTrayItem => ({
  kind: "doc",
  view: trayView({ mimeType: "text/plain", ...view }),
  excerpt,
});

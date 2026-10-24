import type { AgentMdxTagMeta } from "./types";

export type GalleryAttrs = Record<string, never>;

export interface FileDownloadAttrs {
  attachmentId: string;
  label?: string;
}

export const FILE_DOWNLOAD_META = {
  name: "FileDownload",
  parent: "FileGallery",
  placement: "block",
  selfClosing: true,
  description:
    "A download card for a file published into this conversation; a published image renders as an inline tile that zooms on click.",
  example: '<FileDownload attachmentId="clx123" label="Report" />',
  whenToUse:
    "For every non-video file returned by PublishFiles or BrowserScreenshot, images included; a published video uses Video. Image or Gallery cannot reference a published file.",
  propDescriptions: {
    attachmentId: "The exact attachmentId returned by PublishFiles or BrowserScreenshot.",
    label:
      "Optional fallback title while file metadata loads. The actual filename is shown when available. Never put a path or URL here.",
  },
} as const satisfies AgentMdxTagMeta<FileDownloadAttrs>;

export const FILE_GALLERY_META = {
  name: "FileGallery",
  placement: "block",
  selfClosing: false,
  description: "A compact wrapping group of published file cards and image tiles.",
  example:
    '<FileGallery>\n<FileDownload attachmentId="clx123" />\n<FileDownload attachmentId="clx456" />\n</FileGallery>',
  whenToUse:
    "For two or more non-video files returned by PublishFiles or BrowserScreenshot. Nest one FileDownload per attachmentId, including images. Use FileDownload alone for one file.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<GalleryAttrs>;

export const GALLERY_META = {
  name: "Gallery",
  placement: "block",
  selfClosing: false,
  description:
    "A horizontal strip of image thumbnails that zoom on click, one self-closing Image child per picture.",
  example:
    '<Gallery>\n<Image src="https://images.example.com/desk-1.jpg" alt="Standing desk, front" />\n<Image src="https://images.example.com/desk-2.jpg" alt="Standing desk, side" />\n</Gallery>',
  whenToUse:
    "For two or more related images — search results, product shots, screenshots of one flow. A single picture stands alone as Image.",
  propDescriptions: {},
} as const satisfies AgentMdxTagMeta<GalleryAttrs>;

export interface ImageAttrs {
  src?: string;
  assetId?: string;
  title?: string;
  alt: string;
  width?: number;
  height?: number;
}

export const IMAGE_META = {
  name: "Image",
  parent: "Gallery",
  placement: "block",
  selfClosing: true,
  description: "An image from an https URL or a workspace asset, with a zoom-on-click full view.",
  example:
    '<Image src="https://images.example.com/desk-1.jpg" alt="Standing desk assembled" width={1200} height={800} />',
  whenToUse:
    "Inside a Gallery, or alone on its own line for a single picture. Reference workspace uploads by assetId plus title instead of src.",
  propDescriptions: {
    src: "Absolute https image URL. Use either src or assetId, never both.",
    assetId: "Workspace asset id of an uploaded image, always paired with title.",
    title: "The asset's file name, required with assetId.",
    alt: "What the image shows, for screen readers — always set it.",
    width:
      "Natural pixel width in braces, width={1200}; with height it reserves space before load.",
    height: "Natural pixel height in braces, height={800}.",
  },
} as const satisfies AgentMdxTagMeta<ImageAttrs>;

export interface VideoAttrs {
  assetId: string;
  start?: number;
}

export const VIDEO_META = {
  name: "Video",
  placement: "block",
  selfClosing: true,
  description: "A player for a workspace video.",
  example: '<Video assetId="clx123" start={83} />',
  whenToUse:
    "To show a video the reader should watch: a workspace video from a <Video /> tag or [video …] marker, an attachments list, or SearchReintersect, or a video you published with PublishFiles, which renders with Video instead of FileDownload. Pass start to open at the moment you are discussing; to point at several moments, embed the video once and cite each moment with AssetRef and time.",
  propDescriptions: {
    assetId:
      'The video\'s asset id from a <Video assetId="…" /> tag, a [video … asset:ID] marker, an attachments list, SearchReintersect, or the attachmentId PublishFiles returned. Never invent one.',
    start: "Optional whole seconds from the beginning to start playback, start={83} for 1:23.",
  },
} as const satisfies AgentMdxTagMeta<VideoAttrs>;

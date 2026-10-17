import type { AttachmentTrayItem, MessageAttachmentView } from "@/components/chat/model/types";
import { Array, Number as Num } from "effect";
import { albumGrid, fileGridRows, singleFrame, TRAY_MAX_WIDTH, videoFrame } from "./trayLayout";
import { splitTray } from "./traySplit";

const TRAY_GAP_PX = 6;
const FILE_CARD_CHROME_PX = 56;
const FILE_PREVIEW_INSET_PX = 10;
const FILE_PREVIEW_ASPECT = 16 / 9;

const albumHeight = (views: ReadonlyArray<MessageAttachmentView>, width: number) => {
  const album = albumGrid(views);
  const [first] = views;

  if (first === undefined) return [];
  if (album.shape !== "single") return [width / album.aspectRatio];

  const frame = singleFrame(first);

  return [Math.min(width, frame.maxWidth) / frame.aspectRatio];
};

const videoHeight = (view: MessageAttachmentView, width: number) => {
  const frame = videoFrame(view);

  return Math.min(width, frame.maxWidth) / frame.aspectRatio;
};

const fileCardHeight = (cellWidth: number) =>
  Math.max(0, cellWidth - FILE_PREVIEW_INSET_PX) / FILE_PREVIEW_ASPECT + FILE_CARD_CHROME_PX;

export const trayHeight = (items: ReadonlyArray<AttachmentTrayItem>, width: number) => {
  if (items.length === 0) return 0;

  const trayWidth = Math.min(width, TRAY_MAX_WIDTH);
  const cellWidth = (trayWidth - TRAY_GAP_PX) / 2;
  const tray = splitTray(items);
  const blocks = [
    ...albumHeight(tray.images, trayWidth),
    ...Array.map(tray.videos, (view) => videoHeight(view, trayWidth)),
    ...Array.map(fileGridRows(tray.tiles), () => fileCardHeight(cellWidth)),
  ];

  return Num.sumAll(blocks) + Math.max(0, blocks.length - 1) * TRAY_GAP_PX;
};

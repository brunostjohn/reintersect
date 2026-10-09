import { attachmentThumbUrl, attachmentViewerUrl } from "@reintersect/tiptap-svelte";
import { stringAttr } from "./attrs";

const externalImageUrl = (attributes: Record<string, unknown>) => {
  const src = stringAttr(attributes.src);

  return src?.startsWith("https://") ? src : undefined;
};

export const resolveImageUrl = (attributes: Record<string, unknown>) => {
  const assetId = stringAttr(attributes.assetId);

  if (assetId !== undefined) {
    return attachmentViewerUrl({ fileUploadId: assetId, title: stringAttr(attributes.title) });
  }

  return externalImageUrl(attributes);
};

export const resolveImageThumbUrl = (attributes: Record<string, unknown>) => {
  const assetId = stringAttr(attributes.assetId);

  if (assetId !== undefined) {
    return attachmentThumbUrl({ fileUploadId: assetId, title: stringAttr(attributes.title) });
  }

  return externalImageUrl(attributes);
};

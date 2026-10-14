import { getContext, setContext } from "svelte";

const IMAGE_GALLERY_ANALYTICS_CONTEXT = "@reintersect/ui/image-gallery-analytics";

export type ImageGallerySource = "read_only" | "editor" | "agent_chat" | "circle_chat";

export type ImageGalleryOutcome =
  | {
      event: "image_gallery_opened" | "image_gallery_navigated";
      properties: { image_count: number; source: ImageGallerySource };
    }
  | {
      event: "image_gallery_zoomed";
      properties: { source: ImageGallerySource };
    }
  | {
      event: "image_gallery_failed";
      properties: {
        source: ImageGallerySource;
        reason: "viewer_load" | "image_load" | "download";
      };
    };

export type ImageGalleryAnalytics = (outcome: ImageGalleryOutcome) => void;

export const setImageGalleryAnalytics = (callback: ImageGalleryAnalytics) =>
  setContext(IMAGE_GALLERY_ANALYTICS_CONTEXT, callback);

export const getImageGalleryAnalytics = () =>
  getContext<ImageGalleryAnalytics | undefined>(IMAGE_GALLERY_ANALYTICS_CONTEXT);

export const reportImageGalleryOutcome = (
  callback: ImageGalleryAnalytics | undefined,
  outcome: ImageGalleryOutcome,
) => {
  try {
    callback?.(outcome);
  } catch {
    return;
  }
};

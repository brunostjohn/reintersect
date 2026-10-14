import type { ImageGallerySource } from "@reintersect/ui/image-gallery";
import type { AgentGalleryImage } from "./types";
import { ImageGallery, joinGalleryDirectory } from "@reintersect/ui/image-gallery";
import { getContext, setContext } from "svelte";

const IMAGE_GALLERY_CONTEXT = Symbol("agent-image-gallery");

export const provideImageGallery = (source: ImageGallerySource = "agent_chat") => {
  const gallery = setContext(IMAGE_GALLERY_CONTEXT, new ImageGallery<AgentGalleryImage>(source));
  joinGalleryDirectory(gallery);
  return gallery;
};

export const useImageGallery = () =>
  getContext<ImageGallery<AgentGalleryImage> | undefined>(IMAGE_GALLERY_CONTEXT);

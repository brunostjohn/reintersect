import type { AgentGalleryImage } from "./types";
import { ImageGallery } from "@reintersect/ui/image-gallery";
import { getContext, setContext } from "svelte";

const IMAGE_GALLERY_CONTEXT = Symbol("agent-image-gallery");

export const provideImageGallery = () =>
  setContext(IMAGE_GALLERY_CONTEXT, new ImageGallery<AgentGalleryImage>("agent_chat"));

export const useImageGallery = () =>
  getContext<ImageGallery<AgentGalleryImage> | undefined>(IMAGE_GALLERY_CONTEXT);

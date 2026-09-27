import { getContext, setContext } from "svelte";

export type VideoPresentation = "player" | "poster";

const VIDEO_PRESENTATION_KEY: unique symbol = Symbol.for("@reintersect/tiptap/video-presentation");

interface VideoPresentationState {
  readonly current: VideoPresentation;
}

export const useVideoPresentation = () => {
  const state = getContext<VideoPresentationState | undefined>(VIDEO_PRESENTATION_KEY);

  return {
    get current() {
      return state?.current ?? "player";
    },
  };
};

export const setVideoPresentation = (presentation: () => VideoPresentation | undefined) => {
  const inherited = getContext<VideoPresentationState | undefined>(VIDEO_PRESENTATION_KEY);

  setContext<VideoPresentationState>(VIDEO_PRESENTATION_KEY, {
    get current() {
      return presentation() ?? inherited?.current ?? "player";
    },
  });
};

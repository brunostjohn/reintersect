import type { BlockUiFrameHost } from "./types.ts";
import { getContext, setContext } from "svelte";

const BLOCK_UI_FRAME_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-frame");

export const provideBlockUiFrame = (read: () => BlockUiFrameHost) => {
  const host: BlockUiFrameHost = {
    get attribution() {
      return read().attribution;
    },
    get bare() {
      return read().bare;
    },
    get fromDevInstall() {
      return read().fromDevInstall;
    },
    get headingBase() {
      return read().headingBase;
    },
    get inactive() {
      return read().inactive;
    },
  };

  setContext(BLOCK_UI_FRAME_KEY, host);

  return host;
};

export const useBlockUiFrame = () => {
  const host = getContext<BlockUiFrameHost | undefined>(BLOCK_UI_FRAME_KEY);

  return {
    get attribution() {
      return host?.attribution;
    },
    get bare() {
      return host?.bare ?? false;
    },
    get fromDevInstall() {
      return host?.fromDevInstall ?? false;
    },
    get headingBase() {
      return host?.headingBase;
    },
    get inactive() {
      return host?.inactive;
    },
  };
};

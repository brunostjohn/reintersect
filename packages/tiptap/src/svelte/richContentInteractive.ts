import { getContext, setContext } from "svelte";

const RICH_CONTENT_INTERACTIVE_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/rich-content-interactive",
);

export interface RichContentInteractive {
  readonly current: boolean;
}

export const setRichContentInteractive = (isInteractive: () => boolean): RichContentInteractive => {
  const state: RichContentInteractive = {
    get current() {
      return isInteractive();
    },
  };

  setContext(RICH_CONTENT_INTERACTIVE_KEY, state);

  return state;
};

export const getRichContentInteractive = (): RichContentInteractive | undefined =>
  getContext<RichContentInteractive | undefined>(RICH_CONTENT_INTERACTIVE_KEY);

/**
 * Rich content renders fully interactive unless a host explicitly says otherwise, so
 * editors, DMs and the post header keep their behaviour without opting in.
 */
export const useRichContentInteractive = () => {
  const state = getRichContentInteractive();

  return {
    get current() {
      return state?.current ?? true;
    },
  };
};

import type { Attachment } from "svelte/attachments";
import tippy, { type Instance, type Props as TippyProps } from "tippy.js";

export const useTippy: (options?: () => Partial<TippyProps>) => {
  tippy: Attachment;
  ref: { current: Instance | null };
} = (options?: () => Partial<TippyProps>) => {
  const ref = $state<{ current: Instance | null }>({ current: null });

  return {
    tippy: (node: Element) => {
      const tippyInstance = tippy(node, options?.() ?? {});

      ref.current = tippyInstance;

      return () => {
        ref.current = null;
        tippyInstance.destroy();
      };
    },
    ref,
  };
};

import type { MarkConfig } from "@tiptap/core";
import type { BaseMarkCreate } from "#lib/mark.ts";
import type { ReactNativeMarkOptions } from "#lib/react-native/types.ts";
import { ReactMarkViewRenderer } from "@tiptap/react";

export const createReactNativeMark = <Options = any, Storage = any>(
  base: BaseMarkCreate<Options, Storage>,
) => {
  const { baseMarkCreate, options } = base();

  return <T = HTMLElement>(
    extraReactNativeOptions: ReactNativeMarkOptions & Partial<MarkConfig<Options, Storage>>,
  ) => ({
    extension: baseMarkCreate({
      addMarkView() {
        return ReactMarkViewRenderer(extraReactNativeOptions.component);
      },
    }),
    markMapping: { [options.name]: extraReactNativeOptions.component },
  });
};

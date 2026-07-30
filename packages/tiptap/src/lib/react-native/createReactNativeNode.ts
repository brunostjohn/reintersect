import type { NodeConfig } from "@tiptap/core";
import type { BaseNodeCreate } from "#lib/node.ts";
import type { ReactNativeNodeOptions } from "#lib/react-native/types.ts";
import { ReactNodeViewRenderer } from "@tiptap/react";

export const createReactNativeNode = <Options = any, Storage = any>(
  base: BaseNodeCreate<Options, Storage>,
) => {
  const { baseNodeCreate, options } = base();

  return <T = HTMLElement>(
    extraReactNativeOptions: ReactNativeNodeOptions<T> & Partial<NodeConfig<Options, Storage>>,
  ) => ({
    extension: baseNodeCreate({
      addNodeView() {
        return ReactNodeViewRenderer(extraReactNativeOptions.component);
      },
    }),
    nodeMapping: { [options.name]: extraReactNativeOptions.component },
  });
};

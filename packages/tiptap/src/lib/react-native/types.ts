import type { MarkViewProps } from "@tiptap/core";
import type { ReactNodeViewProps } from "@tiptap/react";
import type { FunctionComponent } from "react";

export interface ReactNativeMarkOptions {
  component: FunctionComponent<MarkViewProps>;
}

export interface ReactNativeNodeOptions<T = HTMLElement> {
  component: FunctionComponent<ReactNodeViewProps<T>>;
}

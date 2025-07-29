import type { TiptapProps } from "../Tiptap.svelte";
import { getMessagesExtensions } from "./messages";
import { getPostsExtensions } from "./posts";
import { getCommentsExtensions } from "./comments";
import { getTitleExtensions } from "./title";

type ExtensionConfig = Omit<TiptapProps, "type"> & {
  bubbleMenuContainer?: HTMLElement;
  editorId?: string;
};

type ExtensionType = keyof typeof extensionCallbacks;
type ExtensionCallback = (config: ExtensionConfig) => unknown[];

const extensionCallbacks = {
  messages: getMessagesExtensions,
  posts: getPostsExtensions,
  comments: getCommentsExtensions,
  title: getTitleExtensions,
} as const;

export const getExtensions = (type: ExtensionType, config: ExtensionConfig) => {
  return extensionCallbacks[type]({ ...config, type });
};

export type { ExtensionConfig, ExtensionType, ExtensionCallback };

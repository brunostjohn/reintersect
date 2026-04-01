import type { Contexts } from "$lib/components/tiptap/context";
import type { TiptapProps } from "$lib/components/tiptap/Tiptap.svelte";
import { getCommentsExtensions } from "$lib/components/tiptap/extensions/comments";
import { getMessagesExtensions } from "$lib/components/tiptap/extensions/messages";
import { getPostsExtensions } from "$lib/components/tiptap/extensions/posts";
import { getTitleExtensions } from "$lib/components/tiptap/extensions/title";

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

export const getExtensions = (type: ExtensionType, contexts: Contexts, config: ExtensionConfig) =>
  extensionCallbacks[type]({ ...config, type, contexts });

export type { ExtensionCallback, ExtensionConfig, ExtensionType };

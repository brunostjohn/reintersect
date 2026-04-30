import type { JSONContent } from "@tiptap/core";
import { SvelteMap } from "svelte/reactivity";

export const messageEditKey = (messageId: string) => `message::${messageId}`;
export const commentEditKey = (commentId: string) => `comment::${commentId}`;
export const postTitleEditKey = (postId: string) => `post::title::${postId}`;
export const postContentEditKey = (postId: string) => `post::content::${postId}`;

const drafts = new SvelteMap<string, JSONContent>();

export const editDrafts = {
  start(key: string, content: JSONContent) {
    drafts.set(key, $state.snapshot(content) as JSONContent);
  },

  update(key: string, content: JSONContent) {
    if (drafts.has(key)) {
      drafts.set(key, $state.snapshot(content) as JSONContent);
    }
  },

  confirm(key: string) {
    drafts.delete(key);
  },

  cancel(key: string) {
    drafts.delete(key);
  },

  has(key: string): boolean {
    return drafts.has(key);
  },

  get(key: string): JSONContent | undefined {
    return drafts.get(key);
  },
};

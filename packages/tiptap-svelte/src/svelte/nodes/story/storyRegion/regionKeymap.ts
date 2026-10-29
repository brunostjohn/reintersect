import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { Option, pipe } from "effect";
import {
  bindStoryBackspace,
  bindStoryDelete,
  siblingAfterTextblock,
  siblingBeforeTextblock,
  storyCursor,
} from "#svelte/nodes/story/blockBoundaries.ts";

const isStoryRegion = (node: ProseMirrorNode) => node.type.name === STORY_NODE.region;

export const holdStoryRegionBackspace = (state: EditorState) =>
  pipe(storyCursor(state), Option.flatMap(siblingBeforeTextblock), Option.exists(isStoryRegion));

export const holdStoryRegionDelete = (state: EditorState) =>
  pipe(storyCursor(state), Option.flatMap(siblingAfterTextblock), Option.exists(isStoryRegion));

export const StoryRegionKeymap = Extension.create({
  name: "storyRegionKeymap",
  priority: 1000,

  addKeyboardShortcuts() {
    return {
      ...bindStoryBackspace(() => holdStoryRegionBackspace(this.editor.state)),
      ...bindStoryDelete(() => holdStoryRegionDelete(this.editor.state)),
    };
  },
});

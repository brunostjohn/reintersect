import type { Extensions } from "@tiptap/core";
import type { Doc } from "yjs";
import type {
  StoryAwarenessProvider,
  StoryCollaborator,
} from "#svelte/editor/editorExtensions/story/types.ts";
import { STORY_FRAGMENT } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import {
  renderStoryCaret,
  renderStorySelection,
  storyCaretColor,
} from "#svelte/editor/editorExtensions/story/storyCaret.ts";

export interface StoryCollaborationOptions {
  readonly document: Doc;
  readonly provider: StoryAwarenessProvider;
  readonly user: StoryCollaborator;
}

export const getStoryCollaboration = ({
  document,
  provider,
  user,
}: StoryCollaborationOptions): Extensions => [
  Collaboration.configure({ document, field: STORY_FRAGMENT }),
  CollaborationCaret.configure({
    provider,
    user: { kind: "member", ...user, color: storyCaretColor(user.memberId) },
    render: renderStoryCaret,
    selectionRender: renderStorySelection,
  }),
];

import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import type { IgnoreEnterCondition } from "#svelte/editor/types.ts";
import { Emoji } from "@tiptap/extension-emoji";
import Placeholder from "@tiptap/extension-placeholder";
import { Typography } from "@tiptap/extension-typography";
import { StarterKit } from "@tiptap/starter-kit";
import { toast } from "svelte-sonner";
import { EditorIdExtension, ignoreCmdEnter, PasteCleanup } from "#isomorphic/index.ts";
import {
  collapseSelectionOnEscape,
  ignoreEnter as IgnoreEnterExtension,
  linkWithKeyboardShortcut,
  sendBehavior,
} from "#svelte/editor/editorExtensions/index.ts";
import { emojiSuggestion } from "#svelte/editor/suggestions/emoji/index.ts";
import { SlashCommandExtension } from "#svelte/editor/suggestions/slashMenu/index.ts";
import { createCodeBlock } from "#svelte/nodes/codeBlock/extension.ts";
import {
  FileHandler,
  File as FileNode,
  FilePlaceholder,
  HandleFileInsertion,
  HandleFilePaste,
} from "#svelte/nodes/file/index.ts";
import { Image, ImagePlaceholder } from "#svelte/nodes/image/index.ts";
import { Mention } from "#svelte/nodes/mention/index.ts";

export interface CommentsPresetConfig {
  placeholder?: string;
  editorId?: string;
  onIgnoredEnter?: () => void;
  onSend?: () => void;
  ignoreEnter?: IgnoreEnterCondition;
  contexts: Contexts;
}

export const getCommentsPreset = (config: CommentsPresetConfig): Extensions => {
  const {
    placeholder = "Start typing or press '/' for commands...",
    editorId = "",
    onIgnoredEnter,
    onSend,
    ignoreEnter: ignoreEnterCondition = false,
    contexts,
  } = config;
  const shouldIgnoreEnter =
    typeof ignoreEnterCondition === "function" ? ignoreEnterCondition : () => ignoreEnterCondition;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    SlashCommandExtension,
    Placeholder.configure({
      placeholder: () => placeholder,
    }),
    StarterKit.configure({
      heading: {
        levels: [1, 2, 3],
        HTMLAttributes: {
          class: "tiptap-heading",
        },
      },
      link: false,
      codeBlock: false,
    }),
    linkWithKeyboardShortcut.configure({
      enableClickSelection: true,
      openOnClick: false,
    }),
    createCodeBlock(contexts),
    Typography.configure({}),
    FileNode.configure({ contexts }),
    FilePlaceholder.configure({ contexts }),
    ImagePlaceholder.configure({ contexts }),
    Image.configure({ contexts }),
    Mention.configure({ contexts }),
    FileHandler.configure({
      allowedMimeTypes: [],
      onDrop: HandleFileInsertion,
      onPaste: HandleFilePaste,
      onValidationError: (errors) => {
        errors.forEach((error) => {
          toast.error("file validation error", {
            position: "bottom-right",
            description: error.reason,
          });
        });
      },
    }),
    Emoji.configure({ suggestion: emojiSuggestion }),
    PasteCleanup,
    collapseSelectionOnEscape,
    ignoreCmdEnter,
    ...(ignoreEnterCondition
      ? [IgnoreEnterExtension.configure({ onIgnoredEnter, shouldIgnoreEnter })]
      : []),
    sendBehavior.configure({ contexts, surface: "comments", onSend }),
  ];
};

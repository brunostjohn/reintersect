import type { JSONContent, Editor as TiptapEditor } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";

export type ExtensionType = TiptapContentType;
export type IgnoreEnterCondition = boolean | (() => boolean);

export interface TiptapHandle {
  focusEditor: (pos?: "start" | "end", options?: { scrollIntoView?: boolean }) => void;
  blurEditor: () => boolean | undefined;
  getContent: () => JSONContent | undefined;
  getTrimmedContent: () => JSONContent | undefined;
  isContentEmpty: () => boolean;
  setContent: (content: JSONContent) => boolean | undefined;
  clearContent: () => boolean | undefined;
  get: () => TiptapEditor | null;
  waitUntilReady: () => Promise<TiptapEditor>;
  isActive: (name: string) => boolean | undefined;
  isEmpty: () => boolean | undefined;
  getEditorId: () => string;
  scollIntoView: () => void;
}

export interface TiptapProps {
  class?: string;
  className?: string;
  autofocus?: boolean | "start" | "end" | "all" | number;
  editable?: boolean;
  placeholder?: string;
  compactProse?: boolean;
  json?: JSONContent | null;
  onFocusChange?: (focus: boolean) => void;
  onContentChange?: (content: JSONContent) => void;
  disableDragHandle?: boolean;
  ignoreCmdEnter?: boolean;
  ignoreEnter?: IgnoreEnterCondition;
  disableDefaultExtensions?: boolean;
  shiftEnterIsNewLine?: boolean;
  fuckYourPadding?: boolean;
  disableBubbleMenu?: boolean;
  disableLinkBubbleMenu?: boolean;
  scrollMargin?: number;
  scrollThreshold?: number;
  type: ExtensionType;
  saveKey?: string;
  onIgnoredEnter?: () => void;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
}

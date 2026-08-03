import type { JSONContent } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";

export type ExtensionType = TiptapContentType;
export type IgnoreEnterCondition = boolean | (() => boolean);
export type TiptapFocusPosition = "start" | "end" | "all" | number | boolean;

export interface TiptapConfig {
  /** Create-time only: changing the type requires recreating the controller. */
  type: ExtensionType;
  /** Create-time only. */
  editable?: boolean;
  /** Create-time only. Applied when the editor is attached to the DOM. */
  autofocus?: boolean | "start" | "end" | "all" | number;
  /** Create-time only. */
  placeholder?: string;
  /** Initial document; a persisted draft under saveKey wins when this is absent. */
  content?: JSONContent | null;
  /** Reactive getter: switching keys loads the new key's persisted draft into the editor. */
  saveKey?: () => string | undefined;
  /** Reactive getter. */
  scrollMargin?: () => number | undefined;
  /** Reactive getter. */
  scrollThreshold?: () => number | undefined;
  /** Create-time only. */
  disableDefaultExtensions?: boolean;
  ignoreCmdEnter?: boolean;
  ignoreEnter?: IgnoreEnterCondition;
  shiftEnterIsNewLine?: boolean;
  /**
   * Synchronous capture boundary for content: fires in the same call stack as the editor update
   * so composers can clear and close in one turn without losing state. Reactive presentation
   * belongs in `derived()`/`isFocused` instead. Create-time only, like all config callbacks.
   */
  onContentChangeSync?: (content: JSONContent) => void;
  onIgnoredEnter?: () => void;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onSend?: () => void;
}

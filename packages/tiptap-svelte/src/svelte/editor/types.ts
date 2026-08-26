import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";

export type ExtensionType = TiptapContentType;
export type TiptapFocusPosition = "start" | "end" | "all" | number | boolean;

export interface TiptapConfig {
  /** Create-time only: changing the type requires recreating the controller. */
  type: ExtensionType;
  /** Create-time only. */
  editable?: boolean;
  /**
   * Create-time only. Applied by the controller exactly once, on the first attach; `true`
   * focuses the end of the (possibly restored) content. Re-attaches never move focus.
   */
  autofocus?: boolean | "start" | "end" | "all" | number;
  /** Create-time only. */
  placeholder?: string;
  /** Create-time only. Classes for the editable element itself. */
  editorClass?: string;
  content?: JSONContent | null;
  /** Reactive getter. */
  scrollMargin?: () => number | undefined;
  /** Reactive getter. */
  scrollThreshold?: () => number | undefined;
  /** Create-time only. */
  disableDefaultExtensions?: boolean;
  allowUploads?: boolean;
  onContentChangeSync?: () => void;
  onIgnoredEnter?: () => void;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onSend?: () => void;
}

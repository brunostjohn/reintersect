import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { Extensions, JSONContent } from "@tiptap/core";
import type { SendSurface } from "#svelte/editor/editorExtensions/sendBehaviorContext.ts";
import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/index.ts";

export type ExtensionType = TiptapContentType;
export type TiptapFocusPosition = "start" | "end" | "all" | number | boolean;
export type PlaceholderOption = string | (() => string);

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
  placeholder?: PlaceholderOption;
  /** Create-time only. Classes for the editable element itself. */
  editorClass?: string;
  editorLabel?: string;
  content?: JSONContent | null;
  /** Create-time only. */
  disableDefaultExtensions?: boolean;
  allowUploads?: boolean;
  /** Create-time only. */
  mentions?: boolean;
  tables?: boolean;
  polls?: boolean;
  quotes?: boolean;
  sendSurface?: SendSurface;
  integrationBlocks?: boolean;
  extensions?: Extensions;
  onContentChangeSync?: () => void;
  onIgnoredEnter?: () => void;
  onEscapeStart?: () => void;
  onEscapeEnd?: () => void;
  onSend?: () => void;
  onEmptyEscape?: () => boolean;
  /** Return true to consume Mod-Enter; false falls through to the default newline/send. */
  onModSend?: () => boolean;
  /** Create-time only. Return true to consume the paste; false falls through to ProseMirror. */
  onPaste?: (event: ClipboardEvent) => boolean;
  /** Create-time only. Surface-specific slash commands; presets that support them install the menu. */
  slashCommands?: SlashMenuItem[];
}

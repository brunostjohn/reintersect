import type { LucideIcon } from "lucide-react-native";
import type { EnrichedTextInputInstance, OnChangeStateEvent } from "react-native-enriched-html";
import { m } from "@reintersect/copy/messages";
import { MENTION_INDICATOR } from "@reintersect/tiptap/enriched";
import {
  AtSign,
  Bold,
  Code,
  CodeXml,
  Heading,
  ImageIcon,
  ImagePlay,
  Italic,
  Link,
  List,
  ListOrdered,
  Paperclip,
  Quote,
  Strikethrough,
  Underline,
} from "lucide-react-native";

export type ToolbarStateKey = Exclude<
  keyof OnChangeStateEvent,
  "alignment" | "checkboxList" | "h4" | "h5" | "h6" | "image"
>;

type ToolbarState = OnChangeStateEvent | null;

type EditorCommand = (editor: EnrichedTextInputInstance) => void;

export interface ToolbarMenuOption {
  readonly key: string;
  readonly label: string;
  readonly isActive: (state: ToolbarState) => boolean;
  readonly isBlocking: (state: ToolbarState) => boolean;
  readonly run: (editor: EnrichedTextInputInstance, state: ToolbarState) => void;
}

export type ToolbarAction =
  | { readonly kind: "command"; readonly state: ToolbarStateKey; readonly run: EditorCommand }
  | { readonly kind: "link" }
  | {
      readonly kind: "menu";
      readonly isActive: (state: ToolbarState) => boolean;
      readonly options: readonly ToolbarMenuOption[];
    }
  | { readonly kind: "press"; readonly onPress: () => void };

export interface ToolbarItem {
  readonly key: string;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly action: ToolbarAction;
  readonly dividerAfter?: boolean;
}

interface CommandItemOptions {
  readonly key: ToolbarStateKey;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly run: EditorCommand;
}

const commandItem = ({ run, ...item }: CommandItemOptions): ToolbarItem => ({
  ...item,
  action: { kind: "command", run, state: item.key },
});

interface HeadingOption {
  readonly key: "h1" | "h2" | "h3";
  readonly label: string;
  readonly run: EditorCommand;
}

const HEADINGS: readonly HeadingOption[] = [
  { key: "h1", label: m.editor_heading_1(), run: (editor) => editor.toggleH1() },
  { key: "h2", label: m.editor_heading_2(), run: (editor) => editor.toggleH2() },
  { key: "h3", label: m.editor_heading_3(), run: (editor) => editor.toggleH3() },
];

const activeHeading = (state: ToolbarState) =>
  HEADINGS.find((heading) => state?.[heading.key].isActive);

const TEXT_STYLE_ITEM: ToolbarItem = {
  action: {
    isActive: (state) => activeHeading(state) !== undefined,
    kind: "menu",
    options: [
      {
        isActive: (state) => activeHeading(state) === undefined,
        isBlocking: () => false,
        key: "paragraph",
        label: m.editor_bubble_regular_text(),
        run: (editor, state) => activeHeading(state)?.run(editor),
      },
      ...HEADINGS.map(
        (heading): ToolbarMenuOption => ({
          isActive: (state) => state?.[heading.key].isActive ?? false,
          isBlocking: (state) => state?.[heading.key].isBlocking ?? false,
          key: heading.key,
          label: heading.label,
          run: heading.run,
        }),
      ),
    ],
  },
  icon: Heading,
  key: "textStyle",
  label: m.editor_bubble_text_style_label(),
};

const BOLD_ITEM = commandItem({
  icon: Bold,
  key: "bold",
  label: m.editor_bubble_bold(),
  run: (editor) => editor.toggleBold(),
});

const ITALIC_ITEM = commandItem({
  icon: Italic,
  key: "italic",
  label: m.editor_bubble_italic(),
  run: (editor) => editor.toggleItalic(),
});

const UNDERLINE_ITEM = commandItem({
  icon: Underline,
  key: "underline",
  label: m.editor_bubble_underline(),
  run: (editor) => editor.toggleUnderline(),
});

const STRIKETHROUGH_ITEM = commandItem({
  icon: Strikethrough,
  key: "strikeThrough",
  label: m.dms_format_strikethrough(),
  run: (editor) => editor.toggleStrikeThrough(),
});

const INLINE_CODE_ITEM = commandItem({
  icon: CodeXml,
  key: "inlineCode",
  label: m.editor_bubble_inline_code(),
  run: (editor) => editor.toggleInlineCode(),
});

const BULLET_LIST_ITEM = commandItem({
  icon: List,
  key: "unorderedList",
  label: m.editor_bubble_bulleted_list(),
  run: (editor) => editor.toggleUnorderedList(),
});

const NUMBERED_LIST_ITEM = commandItem({
  icon: ListOrdered,
  key: "orderedList",
  label: m.editor_numbered_list(),
  run: (editor) => editor.toggleOrderedList(),
});

const QUOTE_ITEM = commandItem({
  icon: Quote,
  key: "blockQuote",
  label: m.editor_slash_quote_title(),
  run: (editor) => editor.toggleBlockQuote(),
});

const CODE_BLOCK_ITEM = commandItem({
  icon: Code,
  key: "codeBlock",
  label: m.editor_code_block(),
  run: (editor) => editor.toggleCodeBlock(),
});

const LINK_ITEM: ToolbarItem = {
  action: { kind: "link" },
  icon: Link,
  key: "link",
  label: m.dms_format_link(),
};

const MENTION_ITEM = commandItem({
  icon: AtSign,
  key: "mention",
  label: m.mobile_editor_toolbaritems_mention(),
  run: (editor) => editor.startMention(MENTION_INDICATOR),
});

export const POST_TOOLBAR_ITEMS: readonly ToolbarItem[] = [
  BOLD_ITEM,
  ITALIC_ITEM,
  TEXT_STYLE_ITEM,
  BULLET_LIST_ITEM,
  NUMBERED_LIST_ITEM,
  QUOTE_ITEM,
  INLINE_CODE_ITEM,
  CODE_BLOCK_ITEM,
  LINK_ITEM,
  MENTION_ITEM,
  UNDERLINE_ITEM,
  STRIKETHROUGH_ITEM,
];

export const MESSAGE_TOOLBAR_ITEMS: readonly ToolbarItem[] = [
  BOLD_ITEM,
  ITALIC_ITEM,
  BULLET_LIST_ITEM,
  NUMBERED_LIST_ITEM,
  INLINE_CODE_ITEM,
  LINK_ITEM,
  MENTION_ITEM,
  UNDERLINE_ITEM,
  STRIKETHROUGH_ITEM,
];

export interface ComposerToolbarOptions {
  readonly onAddImages: () => void;
  readonly onAttachFile: () => void;
  readonly onAddGif?: () => void;
  readonly items?: readonly ToolbarItem[];
}

export const composerToolbarItems = ({
  onAddImages,
  onAttachFile,
  onAddGif,
  items = POST_TOOLBAR_ITEMS,
}: ComposerToolbarOptions): readonly ToolbarItem[] => [
  {
    action: { kind: "press", onPress: onAddImages },
    icon: ImageIcon,
    key: "photo",
    label: m.mobile_composer_composerform_add_images(),
  },
  {
    action: { kind: "press", onPress: onAttachFile },
    dividerAfter: onAddGif === undefined,
    icon: Paperclip,
    key: "file",
    label: m.composer_attach_file(),
  },
  ...(onAddGif === undefined
    ? []
    : [
        {
          action: { kind: "press", onPress: onAddGif } as const,
          dividerAfter: true,
          icon: ImagePlay,
          key: "gif",
          label: m.editor_media_picker_gifs(),
        },
      ]),
  ...items,
];

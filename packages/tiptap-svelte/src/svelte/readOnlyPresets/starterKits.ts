import { memoExtension, StoryStarterKit } from "@reintersect/tiptap/isomorphic";
import { Link } from "@tiptap/extension-link";
import { StarterKit } from "@tiptap/starter-kit";

export const richTextStarterKit = memoExtension(() =>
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
);

export const storyStarterKit = memoExtension(() =>
  StoryStarterKit.configure({
    heading: {
      levels: [1, 2, 3],
      HTMLAttributes: {
        class: "tiptap-heading",
      },
    },
    link: false,
    codeBlock: false,
    document: false,
    undoRedo: false,
    trailingNode: false,
  }),
);

export const titleStarterKit = memoExtension(() =>
  StarterKit.configure({
    heading: false,
    codeBlock: false,
    blockquote: false,
    horizontalRule: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    bold: false,
    link: false,
    italic: false,
    underline: false,
    strike: false,
    code: false,
  }),
);

export const agentPromptStarterKit = memoExtension(() =>
  StarterKit.configure({
    heading: false,
    codeBlock: false,
    blockquote: false,
    horizontalRule: false,
    bold: false,
    link: false,
    italic: false,
    underline: false,
    strike: false,
    code: false,
  }),
);

export const RICH_TEXT_LINK_OPTIONS = { enableClickSelection: true, openOnClick: false } as const;

export const readOnlyLink = memoExtension(() => Link.configure(RICH_TEXT_LINK_OPTIONS));

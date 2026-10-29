import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";

interface TiptapContentClassOptions {
  className?: string | null;
  compactProse?: boolean;
  contentType?: TiptapContentType;
  editable?: boolean;
  placeholder?: "placeholder-all" | "placeholder-first";
  readOnly?: boolean;
}

export const tiptapContentClass = ({
  className,
  compactProse = false,
  contentType,
  editable = false,
  placeholder,
  readOnly = false,
}: TiptapContentClassOptions) =>
  [
    "tiptapEditor",
    placeholder,
    "tiptap",
    "ProseMirror",
    "empty-p-line-breaks",
    contentType === "title" && "titleContent",
    contentType === "decisions" && "decisionContent",
    contentType === "story" && "storyContent",
    compactProse && "compactProse",
    editable && "editable",
    readOnly && "read-only",
    className,
  ]
    .filter(Boolean)
    .join(" ");

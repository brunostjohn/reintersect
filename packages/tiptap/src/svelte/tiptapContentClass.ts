interface TiptapContentClassOptions {
  className?: string | null;
  compactProse?: boolean;
  editable?: boolean;
  placeholder?: "placeholder-all" | "placeholder-first";
  readOnly?: boolean;
}

export const tiptapContentClass = ({
  className,
  compactProse = false,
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
    compactProse && "compactProse",
    editable && "editable",
    readOnly && "read-only",
    className,
  ]
    .filter(Boolean)
    .join(" ");

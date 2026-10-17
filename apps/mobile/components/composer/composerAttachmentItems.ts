import type { JSONContent } from "@tiptap/core";
import { Array } from "effect";

interface LocalAttachment {
  readonly localId: string;
}

export type ComposerAttachmentItem<I extends LocalAttachment, F extends LocalAttachment> =
  | {
      readonly kind: "trailing";
      readonly key: string;
      readonly attachment: JSONContent;
      readonly index: number;
    }
  | { readonly kind: "image"; readonly key: string; readonly attachment: I }
  | { readonly kind: "file"; readonly key: string; readonly file: F };

export interface ComposerAttachmentItemsInput<
  I extends LocalAttachment,
  F extends LocalAttachment,
> {
  readonly trailing: ReadonlyArray<JSONContent>;
  readonly images: ReadonlyArray<I>;
  readonly files: ReadonlyArray<F>;
}

export const composerAttachmentItems = <I extends LocalAttachment, F extends LocalAttachment>({
  trailing,
  images,
  files,
}: ComposerAttachmentItemsInput<I, F>): ReadonlyArray<ComposerAttachmentItem<I, F>> => [
  ...Array.map(trailing, (attachment, index) => ({
    kind: "trailing" as const,
    key: `trailing:${attachment.attrs?.id ?? attachment.type}-${index}`,
    attachment,
    index,
  })),
  ...Array.map(images, (attachment) => ({
    kind: "image" as const,
    key: `image:${attachment.localId}`,
    attachment,
  })),
  ...Array.map(files, (file) => ({ kind: "file" as const, key: `file:${file.localId}`, file })),
];

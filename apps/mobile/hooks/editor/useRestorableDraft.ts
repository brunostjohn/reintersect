import type { JSONContent } from "@tiptap/core";
import type { NativeSyntheticEvent } from "react-native";
import type { EnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import type { FileAttachment, FileAttachmentsController } from "@/hooks/useFileAttachments";
import type { ImageAttachment, ImageAttachmentsController } from "@/hooks/useImageAttachments";
import { contentToEnrichedHtml } from "@reintersect/tiptap/enriched";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { captureException } from "@sentry/react-native";
import { Either } from "effect";
import { useEffect, useRef } from "react";

export interface RestorableDraftOptions {
  readonly composer: EnrichedComposer;
  readonly images: Pick<ImageAttachmentsController, "attachments" | "reset" | "restore">;
  readonly files: Pick<FileAttachmentsController, "files" | "reset" | "restore">;
}

interface SentDraft {
  readonly content: JSONContent;
  readonly images: readonly ImageAttachment[];
  readonly files: readonly FileAttachment[];
}

export const useRestorableDraft = ({ composer, images, files }: RestorableDraftOptions) => {
  const textRef = useRef("");
  const attachmentCountRef = useRef(0);
  const attachmentCount = images.attachments.length + files.files.length;

  useEffect(() => {
    attachmentCountRef.current = attachmentCount;
  }, [attachmentCount]);

  const onChangeText = (event: NativeSyntheticEvent<{ value: string }>) => {
    textRef.current = event.nativeEvent.value;
    composer.inputProps.onChangeText?.(event);
  };

  const clear = () => {
    textRef.current = "";
    attachmentCountRef.current = 0;
    composer.clear();
    images.reset();
    files.reset();
  };

  const restore = (sent: SentDraft) => {
    const input = composer.ref.current;
    const empty = textRef.current.trim().length === 0 && attachmentCountRef.current === 0;
    if (!(input && empty)) return false;

    attachmentCountRef.current = sent.images.length + sent.files.length;
    images.restore(sent.images);
    files.restore(sent.files);
    Either.match(contentToEnrichedHtml(sent.content), {
      onLeft: captureException,
      onRight: (html) => {
        textRef.current = plainTextFromContent(sent.content);
        input.setValue(`<html>${html}</html>`);
      },
    });
    return true;
  };

  const capture = (content: JSONContent) => {
    const sent = { content, files: files.files, images: images.attachments };
    return () => restore(sent);
  };

  return { capture, clear, onChangeText };
};

import type { RefObject } from "react";
import type { NativeSyntheticEvent } from "react-native";
import type { OnChangeTextEvent, OnPasteImagesEvent } from "react-native-enriched-html";
import type { EnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import type { TypingBroadcast } from "@/hooks/useRealtimeActivity";
import type { ChatAttachments } from "./useChatAttachments";
import { useRef } from "react";
import { pastedImageSource } from "./attachmentSources";
import { textChange } from "./longPaste";

export interface ChatComposerInputOptions {
  readonly composer: EnrichedComposer;
  readonly latestHtml: RefObject<string>;
  readonly attachments: ChatAttachments;
  readonly typing: TypingBroadcast;
}

export const useChatComposerInput = ({
  composer,
  latestHtml,
  attachments,
  typing,
}: ChatComposerInputOptions) => {
  const baseline = useRef<string | null>(composer.defaultValue === undefined ? "" : null);

  const expectProgrammaticText = () => {
    baseline.current = null;
  };

  const replaceHtml = (html: string) => {
    expectProgrammaticText();
    composer.ref.current?.setValue(html);
  };

  const onChangeText = (event: NativeSyntheticEvent<OnChangeTextEvent>) => {
    composer.inputProps.onChangeText?.(event);

    const next = event.nativeEvent.value;
    const change = textChange(baseline.current, next);
    if (change.kind === "pasted" && attachments.addLongText(change.text)) {
      replaceHtml(latestHtml.current);
      return;
    }

    baseline.current = next;
    if (change.kind === "seed") return;
    if (next.trim().length > 0) typing.pulse();
    else typing.stop();
  };

  const onPasteImages = (event: NativeSyntheticEvent<OnPasteImagesEvent>) =>
    attachments.add(event.nativeEvent.images.map(pastedImageSource));

  return { inputProps: { onChangeText, onPasteImages }, expectProgrammaticText, replaceHtml };
};

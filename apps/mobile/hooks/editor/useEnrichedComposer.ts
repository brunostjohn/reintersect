import type { JSONContent } from "@tiptap/core";
import type { NativeSyntheticEvent } from "react-native";
import type {
  EnrichedTextInputInstance,
  EnrichedTextInputProps,
  OnChangeStateEvent,
} from "react-native-enriched-html";
import { contentToEnrichedHtml, enrichedHtmlToContent } from "@reintersect/tiptap/enriched";
import { isEmptyContent, trimJsonContent } from "@reintersect/tiptap/isomorphic";
import * as Sentry from "@sentry/react-native";
import { Either } from "effect";
import { type RefObject, useRef, useState } from "react";

export interface EnrichedSelection {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface UseEnrichedComposerOptions {
  readonly initialContent?: JSONContent | null;
  readonly draftHtml?: string;
  readonly onHtmlChange?: (html: string) => void;
}

export interface EnrichedComposer {
  readonly ref: RefObject<EnrichedTextInputInstance | null>;
  readonly defaultValue: string | undefined;
  readonly encodingFailed: boolean;
  readonly isEmpty: boolean;
  readonly toolbarState: OnChangeStateEvent | null;
  readonly selection: RefObject<EnrichedSelection>;
  readonly inputProps: Pick<
    EnrichedTextInputProps,
    "defaultValue" | "onChangeHtml" | "onChangeSelection" | "onChangeState" | "onChangeText"
  >;
  readonly getContentForSubmit: () => Promise<JSONContent | null>;
  readonly clear: () => void;
}

const encodeInitialContent = (content: JSONContent | null | undefined) => {
  if (!content) return { html: undefined, failed: false };
  return Either.match(contentToEnrichedHtml(content), {
    onLeft: (error) => {
      Sentry.captureException(error);
      return { html: undefined, failed: true };
    },
    onRight: (html) => ({ html, failed: false }),
  });
};

export const useEnrichedComposer = ({
  initialContent,
  draftHtml,
  onHtmlChange,
}: UseEnrichedComposerOptions = {}): EnrichedComposer => {
  const ref = useRef<EnrichedTextInputInstance | null>(null);
  const selection = useRef<EnrichedSelection>({ end: 0, start: 0, text: "" });

  const [initialEncoding] = useState(() => encodeInitialContent(initialContent));
  const [defaultValue] = useState<string | undefined>(() => draftHtml ?? initialEncoding.html);
  const encodingFailed = initialEncoding.failed && draftHtml === undefined;
  const [isEmpty, setIsEmpty] = useState(() => {
    if (draftHtml) return false;
    return !initialContent || isEmptyContent(initialContent);
  });
  const [toolbarState, setToolbarState] = useState<OnChangeStateEvent | null>(null);

  const lastReportedHtmlRef = useRef<string>(defaultValue ?? "");

  const handleChangeHtml = (event: NativeSyntheticEvent<{ value: string }>) => {
    const html = event.nativeEvent.value;
    if (html === lastReportedHtmlRef.current) return;
    lastReportedHtmlRef.current = html;
    onHtmlChange?.(html);
  };

  const handleChangeText = (event: NativeSyntheticEvent<{ value: string }>) => {
    setIsEmpty(event.nativeEvent.value.trim().length === 0);
  };

  const handleChangeState = (event: NativeSyntheticEvent<OnChangeStateEvent>) => {
    setToolbarState(event.nativeEvent);
  };

  const handleChangeSelection = (
    event: NativeSyntheticEvent<{ start: number; end: number; text: string }>,
  ) => {
    selection.current = event.nativeEvent;
  };

  const getContentForSubmit = async (): Promise<JSONContent | null> => {
    if (encodingFailed) return null;
    const html = await ref.current?.getHTML().catch((error: unknown) => {
      Sentry.captureException(error);
      return "";
    });
    const parsed = Either.match(enrichedHtmlToContent(html ?? ""), {
      onLeft: (error) => {
        Sentry.captureException(error);
        return null;
      },
      onRight: (content) => trimJsonContent(content),
    });
    return parsed;
  };

  const clear = () => {
    ref.current?.setValue("");
    lastReportedHtmlRef.current = "";
    selection.current = { end: 0, start: 0, text: "" };
    setIsEmpty(true);
  };

  const inputProps = {
    defaultValue,
    onChangeHtml: handleChangeHtml,
    onChangeSelection: handleChangeSelection,
    onChangeState: handleChangeState,
    onChangeText: handleChangeText,
  };

  return {
    clear,
    defaultValue,
    encodingFailed,
    getContentForSubmit,
    inputProps,
    isEmpty,
    ref,
    selection,
    toolbarState,
  };
};

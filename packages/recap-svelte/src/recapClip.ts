import type { CallClipAnchor, CallClipBody, TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { RecapClipCall, RecapCopyOptions } from "./types";
import {
  CALL_CLIP_TEXT_MAX_LENGTH,
  CallClipSchema,
  createTextAnchor,
  projectAnchorText,
  resolveTextAnchor,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe, Schema } from "effect";
import { elementOf, rangeBlockText, textOffsetWithin } from "./recapClipDom";
import { readRecapRangeSlices, recapTranscriptQuote } from "./recapTranscriptQuote";

// i18n-ignore: CSS selector
const MESSAGE_SELECTOR = "[data-recap-message]";

// i18n-ignore: CSS selector
const MESSAGE_BODY_SELECTOR = '[data-recap-message-body], [data-anchor-kind="callMessage"]';

interface MessageAnchorOptions {
  readonly body: JSONContent;
  readonly selected: string;
  readonly start: number;
}

export const recapMessageAnchor = ({ body, selected, start }: MessageAnchorOptions) =>
  pipe(
    Option.liftPredicate(
      selected.trim(),
      (exact) => exact.length > 0 && exact.length <= TEXT_ANCHOR_EXACT_MAX_LENGTH,
    ),
    Option.flatMap((exact) => {
      const text = projectAnchorText(body);
      const anchor: TextAnchor = { exact, prefix: "", suffix: "", start };

      return Option.map(Option.fromNullable(resolveTextAnchor({ text, anchor })), (range) =>
        createTextAnchor({ text, ...range }),
      );
    }),
    Option.filter(({ exact }) => exact.trim().length > 0),
  );

interface RecapClipBodyOptions {
  readonly range: Range;
  readonly call: RecapClipCall;
  readonly options: RecapCopyOptions;
}

const messageRowOf = (range: Range) => {
  const row = elementOf(range.startContainer)?.closest<HTMLElement>(MESSAGE_SELECTOR);

  return row?.contains(range.endContainer) ? Option.some(row) : Option.none();
};

const transcriptBody = ({ range, call, options }: RecapClipBodyOptions) =>
  pipe(
    Option.fromNullable(readRecapRangeSlices(range)),
    Option.flatMap(({ slices }) =>
      recapTranscriptQuote({ slices, segments: options.segments, speakers: options.speakers }),
    ),
    Option.map(
      (quote): CallClipBody => ({
        _tag: "transcript",
        ...quote,
        spokenAt:
          call.timelineOriginMs === null ? null : Math.round(call.timelineOriginMs + quote.startMs),
      }),
    ),
  );

const chatBody = ({ range, options }: RecapClipBodyOptions) =>
  Option.gen(function* () {
    const row = yield* messageRowOf(range);
    const container = yield* Option.fromNullable(
      elementOf(range.startContainer)?.closest(MESSAGE_BODY_SELECTOR),
    );
    const message = yield* Option.fromNullable(options.message(row.dataset.recapMessage ?? ""));

    if (!(row.contains(container) && container.contains(range.endContainer))) {
      return yield* Option.none();
    }

    const anchor = yield* recapMessageAnchor({
      body: message.body,
      selected: rangeBlockText(range),
      start: textOffsetWithin(container, range.startContainer, range.startOffset),
    });

    return {
      _tag: "chat",
      messageId: message.id,
      authorName: message.name,
      sentAt: message.createdAt,
      anchor,
    } satisfies CallClipBody;
  });

const textAnchorOf = (range: Range) =>
  Option.getOrNull(
    Option.orElse(
      Option.flatMap(Option.fromNullable(readRecapRangeSlices(range)), ({ slices }) =>
        Option.map(Array.head(slices), ({ seq }): CallClipAnchor => ({ kind: "segment", seq })),
      ),
      () =>
        Option.flatMap(messageRowOf(range), (row) =>
          Option.map(
            Option.fromNullable(row.dataset.recapMessage),
            (messageId): CallClipAnchor => ({ kind: "message", messageId }),
          ),
        ),
    ),
  );

export interface RecapClipOfRangeOptions {
  readonly range: Range;
  readonly text: string;
  readonly options: RecapCopyOptions;
}

export const recapClipOfRange = ({ range, text, options }: RecapClipOfRangeOptions) =>
  Option.gen(function* () {
    const call = yield* Option.fromNullable(options.call);
    const clipped = yield* Option.liftPredicate(text.trim(), (value) => value.length > 0);

    const input = { range, call, options };
    const body = Option.getOrElse(
      Option.orElse(transcriptBody(input), () => chatBody(input)),
      (): CallClipBody => ({ _tag: "text", anchor: textAnchorOf(range) }),
    );

    return yield* Schema.decodeUnknownOption(CallClipSchema)({
      source: call.source,
      title: call.title.trim(),
      body,
      text: clipped.slice(0, CALL_CLIP_TEXT_MAX_LENGTH),
    });
  });

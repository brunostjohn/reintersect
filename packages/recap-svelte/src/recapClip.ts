import type { CallClipBody, TextAnchor } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { RecapClipCall, RecapCopyOptions, RecapUnitGroup } from "./types";
import {
  CALL_CLIP_TEXT_MAX_LENGTH,
  CallClipAnchorSchema,
  CallClipSchema,
  createTextAnchor,
  projectAnchorText,
  resolveTextAnchor,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option, pipe, Schema } from "effect";
import { clampRange, elementOf, rangeBlockText, textOffsetWithin } from "./recapClipDom";
import {
  MESSAGE_ATTRIBUTE,
  MESSAGE_SELECTOR,
  recapUnitGroups,
  SEGMENT_ATTRIBUTE,
} from "./recapClipUnits";
import { recapSummaryBody } from "./recapSummaryClip";
import { recapTargetOf } from "./recapTarget";
import { readRecapRangeSlices, recapTranscriptQuote } from "./recapTranscriptQuote";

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
    const container = yield* Option.fromNullable(row.querySelector(MESSAGE_BODY_SELECTOR));
    const message = yield* Option.fromNullable(options.message(row.dataset.recapMessage ?? ""));

    const selected = clampRange({ range, start: container, end: container });
    const anchor = yield* recapMessageAnchor({
      body: message.body,
      selected: rangeBlockText(selected),
      start: textOffsetWithin(container, selected.startContainer, selected.startOffset),
    });

    return {
      _tag: "chat",
      messageId: message.id,
      authorName: message.name,
      sentAt: message.createdAt,
      anchor,
    } satisfies CallClipBody;
  });

const groupAnchor = ({ kind, first }: RecapUnitGroup) =>
  pipe(
    Match.value(kind).pipe(
      Match.when("transcript", () => ({
        kind: "segment",
        seq: Number(first.getAttribute(SEGMENT_ATTRIBUTE)),
      })),
      Match.when("chat", () => ({
        kind: "message",
        messageId: first.getAttribute(MESSAGE_ATTRIBUTE),
      })),
      Match.when("summary", () => ({
        kind: "summary",
        target: Option.getOrNull(recapTargetOf(first)),
      })),
      Match.exhaustive,
    ),
    Schema.decodeUnknownOption(CallClipAnchorSchema),
    Option.getOrNull,
  );

interface RecapGroupClipOptions {
  readonly group: RecapUnitGroup;
  readonly call: RecapClipCall;
  readonly options: RecapCopyOptions;
}

const groupBody = ({ group: { kind, range }, call, options }: RecapGroupClipOptions) =>
  Match.value(kind).pipe(
    Match.when("transcript", () => transcriptBody({ range, call, options })),
    Match.when("chat", () => chatBody({ range, call, options })),
    Match.when("summary", () => recapSummaryBody(range)),
    Match.exhaustive,
  );

interface RecapClipDraft {
  readonly call: RecapClipCall;
  readonly body: CallClipBody;
  readonly text: string;
}

const decodeClip = ({ call, body, text }: RecapClipDraft) =>
  Schema.decodeUnknownOption(CallClipSchema)({
    source: call.source,
    title: call.title.trim(),
    body,
    text: text.slice(0, CALL_CLIP_TEXT_MAX_LENGTH),
  });

const groupClip = (input: RecapGroupClipOptions) => {
  const text = rangeBlockText(input.group.range).trim();

  return Option.orElse(
    Option.flatMap(groupBody(input), (body) => decodeClip({ call: input.call, body, text })),
    () =>
      decodeClip({
        call: input.call,
        body: { _tag: "text", anchor: groupAnchor(input.group) },
        text,
      }),
  );
};

export interface RecapClipsOfRangeOptions {
  readonly range: Range;
  readonly text: string;
  readonly options: RecapCopyOptions;
}

export const recapClipsOfRange = ({ range, text, options }: RecapClipsOfRangeOptions) =>
  Option.gen(function* () {
    const call = yield* Option.fromNullable(options.call);
    const whole = yield* Option.liftPredicate(text.trim(), (value) => value.length > 0);

    const clips = Option.match(recapUnitGroups(range), {
      onNone: () =>
        Option.toArray(decodeClip({ call, body: { _tag: "text", anchor: null }, text: whole })),
      onSome: (groups) => Array.filterMap(groups, (group) => groupClip({ group, call, options })),
    });

    return yield* Option.liftPredicate(clips, Array.isNonEmptyArray);
  });

import type { ProposalChannel } from "./types.ts";
import { Array, Option, Order, pipe } from "effect";
import { DEFAULT_CIRCLE_EMOJI } from "./deterministic.ts";

const MAX_NAME_LENGTH = 60;

export const MAX_REASON_LENGTH = 200;

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const CHANNEL_NAME_EDGE = "[\\p{L}\\p{N}_#-]";

const LONGEST_FIRST = Order.mapInput(Order.reverse(Order.number), (name: string) => name.length);

export const truncate = (value: string, maxLength: number) =>
  Array.fromIterable(value).slice(0, maxLength).join("").trim();

export const cleanName = (name: string) =>
  truncate(name.replace(/^#+/, "").replace(/\s+/g, " ").trim(), MAX_NAME_LENGTH);

export const normalizeEmoji = (emoji: string) => {
  const trimmed = emoji.trim();
  const graphemes = Array.fromIterable(GRAPHEMES.segment(trimmed));

  return graphemes.length === 1 && PICTOGRAPHIC.test(trimmed) ? trimmed : DEFAULT_CIRCLE_EMOJI;
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const channelMentioner = (channels: ReadonlyArray<ProposalChannel>) => {
  const pattern = pipe(
    Array.dedupe(Array.map(channels, (channel) => channel.name)),
    Array.filter((name) => name.length > 0),
    Array.sort(LONGEST_FIRST),
    Array.map(escapeRegExp),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.map(
      (names) =>
        new RegExp(`(?<!${CHANNEL_NAME_EDGE})(${names.join("|")})(?!${CHANNEL_NAME_EDGE})`, "gu"),
    ),
  );

  return (text: string) =>
    Option.match(pattern, {
      onNone: () => text,
      onSome: (mention) => text.replace(mention, "#$1"),
    });
};

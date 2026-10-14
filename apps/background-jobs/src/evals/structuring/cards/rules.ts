import type { CardItem } from "#evals/structuring/cards/items";
import {
  LINE_MAX_LENGTH,
  modelText,
  TITLE_MAX_LENGTH,
} from "@reintersect/chat-structuring/contract";
import { Array, Option, pipe } from "effect";

const TRAILING = /[\s,;:.!?–—-]+$/u;

const firstLine = (text: string) =>
  Option.getOrElse(
    Array.findFirst(text.split(/\r?\n/), (line) => line.trim() !== ""),
    () => "",
  );

export const cutAtWord = (text: string, maxLength: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  const points = Array.fromIterable(flat);

  if (points.length <= maxLength) return flat.replace(TRAILING, "");

  const head = Array.join(Array.take(points, maxLength), "");
  const atBoundary = Option.exists(Array.get(points, maxLength), (next) => next === " ");

  return pipe(
    Option.liftPredicate(head.lastIndexOf(" "), (space) => space > 0 && !atBoundary),
    Option.match({ onNone: () => head, onSome: (space) => head.slice(0, space) }),
  ).replace(TRAILING, "");
};

const sentenceCase = (text: string) =>
  text === "" ? text : `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

export const rulesCardText = (item: CardItem) =>
  item.field === "title"
    ? sentenceCase(
        cutAtWord(firstLine(modelText(Array.headNonEmpty(item.messages))), TITLE_MAX_LENGTH),
      )
    : sentenceCase(
        cutAtWord(firstLine(modelText(Array.lastNonEmpty(item.messages))), LINE_MAX_LENGTH),
      );

import type { ChatMessage } from "#contract/index";
import { Array, String } from "effect";

const MENTION = /@[\w-]+/g;

const REFERENCE = /\[ref:[^\]]*\]/g;

const LINK = /\bhttps?:\/\/\S+/g;

const CURLY_QUOTE = /[‘’]/g;

const EMOJI = /\p{Extended_Pictographic}|:[a-z0-9_+-]+:/u;

const DECORATION = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|:[a-z0-9_+-]+:/gu;

const SYMBOLS_AND_SPACE = /[\p{P}\p{S}\s]/gu;

const SECOND_PERSON = /\b(?:you|u|your|ur|you're|youre|yours|y'all|yall)\b/;

export const normalizedText = (text: string) =>
  text
    .replace(CURLY_QUOTE, "'")
    .replace(MENTION, " ")
    .replace(REFERENCE, " ")
    .replace(LINK, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export const wordsOf = (text: string) =>
  Array.filter(String.split(normalizedText(text), " "), String.isNonEmpty);

const bareText = (text: string) =>
  text.replace(REFERENCE, "").replace(DECORATION, "").replace(SYMBOLS_AND_SPACE, "");

export const isEmojiOnly = (text: string) => EMOJI.test(text) && bareText(text) === "";

export const isGifOnly = (message: ChatMessage) =>
  Array.isNonEmptyReadonlyArray(message.attachments) &&
  Array.every(message.attachments, ({ kind }) => kind === "gif") &&
  bareText(message.text) === "";

export const isReactionOnly = (message: ChatMessage) =>
  isGifOnly(message) || (message.attachments.length === 0 && isEmojiOnly(message.text));

export const isSecondPerson = (text: string) => SECOND_PERSON.test(normalizedText(text));

import { String } from "effect";

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

const CURLY_APOSTROPHE = /[‘’]/g;

export const straightened = (text: string) => text.replace(CURLY_APOSTROPHE, "'");

export const escaped = (text: string) => text.replace(REGEX_SPECIAL, "\\$&");

export const wordCount = (text: string) => text.split(/\s+/u).filter(String.isNonEmpty).length;

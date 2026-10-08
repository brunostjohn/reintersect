import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const IOS_TEXT_STYLES = [
  "largetitle",
  "title1",
  "title2",
  "title3",
  "headline",
  "body",
  "callout",
  "subhead",
  "footnote",
  "caption1",
  "caption2",
];

const twMerge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: IOS_TEXT_STYLES }] } },
});

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

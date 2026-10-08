import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

export const wrapApollo = (key?: string | null) => {
  if (!key) return undefined;
  const subdomain = process.env.EXPO_APP_STAGE ?? ("local-dev" as string);
  if (subdomain === "production") {
    return `https://apollo.cdn.reintersect.com/${key}`;
  }

  return `https://${subdomain === "undeployed" ? "local-dev" : subdomain}.apollo.cdn-internal.corp.reintersect.com/${key}`;
};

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

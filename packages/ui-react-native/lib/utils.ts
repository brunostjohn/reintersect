import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export const wrapApollo = (key?: string | null) => {
  if (!key) return undefined;
  const subdomain = process.env.EXPO_APP_STAGE ?? ("local-dev" as string);
  if (subdomain === "production") {
    return `https://apollo.cdn.reintersect.com/${key}`;
  }

  return `https://${subdomain === "undeployed" ? "local-dev" : subdomain}.apollo.cdn-internal.corp.reintersect.com/${key}`;
};

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

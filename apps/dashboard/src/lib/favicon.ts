import { Option } from "effect";

export const hostnameOf = Option.liftThrowable((url: string) => new URL(url).hostname);

export const faviconUrl = (hostname: string) =>
  `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`;

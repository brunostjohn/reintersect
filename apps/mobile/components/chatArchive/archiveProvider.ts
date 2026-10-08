import type { ChatArchiveProvider } from "./types";

export const CHAT_ARCHIVE_PROVIDERS = [
  "slack",
  "discord",
] as const satisfies ReadonlyArray<ChatArchiveProvider>;

export interface ChatArchiveHrefOptions {
  readonly slug: string;
  readonly provider: ChatArchiveProvider;
  readonly messageId?: string;
}

export const chatArchiveHref = ({ slug, provider, messageId }: ChatArchiveHrefOptions) => {
  const params = { slug, ...(messageId !== undefined && { message: messageId }) };

  return provider === "discord"
    ? { pathname: "/circle/[slug]/discord" as const, params }
    : { pathname: "/circle/[slug]/slack" as const, params };
};

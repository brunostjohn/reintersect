import type { RunOptions } from "@reintersect/database/zero";
import { parsePermalinkPath } from "@reintersect/effect/schema";

interface ResolveCachedOrCompleteOptions<TValue, TResult> {
  read: (options?: RunOptions) => Promise<TValue>;
  resolve: (value: TValue) => TResult | undefined;
}

export const resolveCachedOrComplete = async <TValue, TResult>({
  read,
  resolve,
}: ResolveCachedOrCompleteOptions<TValue, TResult>) => {
  const cached = resolve(await read());
  return cached ?? resolve(await read({ type: "complete" }));
};

export const parseMentionLink = (url: URL, allowedOrigins: ReadonlyArray<string>) => {
  const origins = new Set(allowedOrigins.map((origin) => new URL(origin).origin));
  if (!origins.has(url.origin) || url.username || url.password || url.search || url.hash) return;

  const target = parsePermalinkPath(url.pathname);
  if (target?.kind === "agentConversation") return;
  return target;
};

import type { AuthorizedPreview } from "#types";
import { Array, Either, Option } from "effect";

interface RedirectLocationOptions {
  readonly location: string;
  readonly publicUrl: URL;
  readonly target: AuthorizedPreview["target"];
  readonly redirectOrigins: AuthorizedPreview["redirectOrigins"];
}

export const redirectLocation = ({
  location,
  publicUrl,
  target,
  redirectOrigins,
}: RedirectLocationOptions) => {
  const redirect = Either.getOrNull(Either.try(() => new URL(location, publicUrl)));
  if (redirect === null) return location;
  if (redirect.origin === target.origin)
    return `${publicUrl.origin}${redirect.pathname}${redirect.search}${redirect.hash}`;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(redirect.hostname)) return location;

  const port = Number(redirect.port || (redirect.protocol === "https:" ? 443 : 80));
  const protocol = redirect.protocol.slice(0, -1);
  const mapping = Array.findFirst(
    redirectOrigins,
    (entry) => entry.port === port && entry.protocol === protocol,
  );
  const current = port === target.port && protocol === target.protocol;
  const origin = current
    ? publicUrl.origin
    : Option.getOrNull(Option.map(mapping, (entry) => entry.origin));

  return origin === null
    ? location
    : `${origin}${redirect.pathname}${redirect.search}${redirect.hash}`;
};

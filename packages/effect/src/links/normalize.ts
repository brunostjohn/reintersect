import { Array, Option, pipe } from "effect";
import { parseLinkUrl } from "#links/schema";

const DEFAULT_PORTS: Readonly<Record<string, string>> = { "http:": "80", "https:": "443" };
const TRACKING_PARAM_PREFIX = "utm_";
const TRACKING_PARAM_NAMES: ReadonlyArray<string> = [
  "fbclid",
  "gclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "dclid",
  "twclid",
  "igshid",
  "ref_src",
  "mc_cid",
  "mc_eid",
];
const WWW_PREFIX = "www.";

const isTrackingParam = (name: string) =>
  name.startsWith(TRACKING_PARAM_PREFIX) || TRACKING_PARAM_NAMES.includes(name);

const normalizeParsedUrl = (url: URL) => {
  const normalized = new URL(url.href);
  const kept = Array.filter(
    Array.fromIterable(url.searchParams.entries()),
    ([name]) => !isTrackingParam(name),
  );

  normalized.protocol = url.protocol.toLowerCase();
  normalized.hostname = url.hostname.toLowerCase();
  normalized.hash = "";
  normalized.port = normalized.port === DEFAULT_PORTS[normalized.protocol] ? "" : normalized.port;
  normalized.search = new URLSearchParams(kept).toString();

  return normalized.toString();
};

export const normalizeLinkUrl = (url: string) =>
  pipe(
    parseLinkUrl(url),
    Option.map(normalizeParsedUrl),
    Option.getOrElse(() => url),
  );

export const linkHostname = (url: string) =>
  pipe(
    parseLinkUrl(url),
    Option.map(({ hostname }) => hostname.toLowerCase()),
    Option.map((hostname) =>
      hostname.startsWith(WWW_PREFIX) ? hostname.slice(WWW_PREFIX.length) : hostname,
    ),
    Option.getOrElse(() => ""),
  );

import { Array, HashSet, Option, pipe, Record } from "effect";

export const CHANNEL_PREFIXES = HashSet.make(
  "team",
  "teams",
  "proj",
  "project",
  "inc",
  "incident",
  "help",
  "ask",
  "ext",
  "shared",
  "alert",
  "alerts",
  "notif",
  "notifications",
  "feed",
  "feeds",
  "bot",
  "bots",
  "sys",
  "logs",
  "loc",
  "social",
  "fun",
  "announce",
  "announcements",
  "triage",
  "event",
  "events",
  "temp",
  "tmp",
  "wg",
  "guild",
  "sig",
  "oncall",
  "rfc",
  "launch",
  "sev",
);

export const CHANNEL_ABBREVIATIONS: Record.ReadonlyRecord<string, string> = {
  be: "backend",
  fe: "frontend",
  eng: "engineering",
  infra: "infrastructure",
  cs: "customer success",
  cx: "customer experience",
  gtm: "go to market",
  mktg: "marketing",
  mkt: "marketing",
  ops: "operations",
  hr: "people",
  pm: "product",
  qa: "quality",
  sre: "reliability",
  ml: "machine learning",
  ds: "data science",
  biz: "business",
  bizdev: "business development",
  fin: "finance",
  des: "design",
  dev: "development",
  devrel: "developer relations",
  sec: "security",
  perf: "performance",
  eu: "europe",
  na: "north america",
  apac: "asia pacific",
  latam: "latin america",
};

const TOKEN_BOUNDARY =
  /[-_.\s]+|(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/u;

const LONG_NUMBER = /^\p{N}{4,}$/u;

const expandAbbreviation = (token: string) =>
  Option.match(Record.get(CHANNEL_ABBREVIATIONS, token), {
    onNone: () => [token],
    onSome: (words) => words.split(" "),
  });

export const tokenizeChannelName = (name: string) => {
  const raw = pipe(
    name.split(TOKEN_BOUNDARY),
    Array.map((token) => token.toLowerCase()),
    Array.filter((token) => token.length > 0),
  );
  const prefix = Option.filter(Array.head(raw), (token) => HashSet.has(CHANNEL_PREFIXES, token));

  const words = pipe(
    raw,
    Array.flatMap(expandAbbreviation),
    Array.filter((token) => !LONG_NUMBER.test(token)),
    Array.dedupe,
  );
  const unprefixed = Option.match(prefix, {
    onNone: () => words,
    onSome: (stripped) => Array.filter(words, (token) => token !== stripped),
  });

  return {
    prefix,
    tokens: Array.isNonEmptyReadonlyArray(unprefixed) ? unprefixed : words,
  };
};

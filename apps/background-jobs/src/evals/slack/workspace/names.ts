import type { Array } from "effect";
import type { OfficeEntry } from "#evals/slack/workspace/types";

export const COMPANY_PREFIXES: Array.NonEmptyReadonlyArray<string> = [
  "bright",
  "north",
  "quiet",
  "silver",
  "iron",
  "maple",
  "cedar",
  "river",
  "lumen",
  "nova",
  "orbit",
  "harbor",
  "summit",
  "copper",
  "willow",
];

export const COMPANY_SUFFIXES: Array.NonEmptyReadonlyArray<string> = [
  "loop",
  "stack",
  "field",
  "works",
  "forge",
  "line",
  "wave",
  "path",
  "grid",
  "post",
];

export const PARTNER_PREFIXES: Array.NonEmptyReadonlyArray<string> = [
  "acme",
  "globex",
  "initech",
  "umbrella",
  "vandelay",
  "wonka",
  "tyrell",
  "soylent",
  "dunder",
  "sterling",
  "aperture",
  "oscorp",
  "monarch",
  "hooli",
  "cyberdyne",
  "gringotts",
  "prestige",
  "stark",
  "wayne",
  "duff",
];

export const PARTNER_SUFFIXES: Array.NonEmptyReadonlyArray<string> = [
  "",
  "-labs",
  "-health",
  "-bank",
  "-retail",
];

export const OFFICES: Array.NonEmptyReadonlyArray<OfficeEntry> = [
  { slug: "dublin", stems: ["dublin", "dub"] },
  { slug: "san-francisco", stems: ["sf", "san-francisco"] },
  { slug: "new-york", stems: ["nyc", "new-york"] },
  { slug: "london", stems: ["london", "ldn"] },
  { slug: "berlin", stems: ["berlin", "ber"] },
  { slug: "toronto", stems: ["toronto", "yyz"] },
  { slug: "sydney", stems: ["sydney", "syd"] },
  { slug: "singapore", stems: ["singapore", "sg"] },
  { slug: "austin", stems: ["austin", "atx"] },
  { slug: "lisbon", stems: ["lisbon", "lis"] },
];

export const GENERAL_SOCIAL_NAMES: Array.NonEmptyReadonlyArray<string> = [
  "random",
  "watercooler",
  "off-topic",
  "fun",
  "chit-chat",
  "banter",
  "lounge",
  "water-cooler",
  "offtopic",
  "chitchat",
];

export const SOCIAL_TOPICS: Array.NonEmptyReadonlyArray<string> = [
  "cats",
  "dogs",
  "pets",
  "running",
  "cycling",
  "climbing",
  "yoga",
  "music",
  "books",
  "gaming",
  "board-games",
  "cooking",
  "coffee",
  "photography",
  "travel",
  "parents",
  "movies",
  "gardening",
  "chess",
  "football",
  "memes",
  "plants",
  "hiking",
  "podcasts",
];

export const COMPANY_WIDE_NAMES: Array.NonEmptyReadonlyArray<string> = [
  "announcements",
  "all-hands",
  "company-news",
  "kudos",
  "ask-anything",
  "shoutouts",
  "whats-new",
  "company-updates",
  "ama",
];

export const CODENAMES: Array.NonEmptyReadonlyArray<string> = [
  "atlas",
  "phoenix",
  "orion",
  "apollo",
  "hermes",
  "nimbus",
  "falcon",
  "aurora",
  "zephyr",
  "titan",
  "voyager",
  "comet",
  "lynx",
  "mercury",
  "polaris",
  "kestrel",
  "juniper",
  "sequoia",
];

export const PROJECT_SUFFIXES: Array.NonEmptyReadonlyArray<string> = [
  "v2",
  "v3",
  "beta",
  "2026",
  "q3",
  "q4",
  "revamp",
  "migration",
];

export const INCIDENT_SYMPTOMS: Array.NonEmptyReadonlyArray<string> = [
  "outage",
  "latency",
  "errors",
  "down",
  "degraded",
  "backlog",
  "timeouts",
  "failover",
  "leak",
];

export const LEGACY_NAMES: Array.NonEmptyReadonlyArray<string> = [
  "old-website",
  "hackweek-2023",
  "hackweek-2024",
  "hiring-2023",
  "offsite-2024",
  "holiday-party-2023",
  "summit-2024",
  "beta-feedback",
  "old-intranet",
  "covid-updates",
];

export const AMBIGUOUS_NAMES: Array.NonEmptyReadonlyArray<string> = [
  "thoughts",
  "misc-2",
  "stuff",
  "projects",
  "notes",
  "ideas",
  "sync",
  "scratch",
  "things",
  "links",
  "til",
  "fyi",
  "chat",
  "updates",
  "questions",
];

export const EMPTY_NAMES: Array.NonEmptyReadonlyArray<string> = [
  "test-channel",
  "untitled",
  "asdf",
  "delete-me",
  "testing-123",
  "new-channel",
  "sandbox",
  "foo",
];

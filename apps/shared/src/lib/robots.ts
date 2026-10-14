const SHARED_PREVIEW_PATHS = [
  "/call/",
  "/connect/",
  "/og/",
  "/post/",
  "/decision/",
  "/chat/",
  "/passport/",
  "/message/",
  "/conversation/",
  "/embed/",
  "/oembed",
] as const;

const UNINDEXED_PATHS = [
  "/call/",
  "/rsvp/",
  "/connect/*/call/",
  "/post/",
  "/decision/",
  "/chat/",
  "/passport/",
  "/message/",
  "/conversation/",
  "/embed/",
] as const;

const LINK_PREVIEW_AGENTS = [
  "Slackbot",
  "Slackbot-LinkExpanding",
  "Twitterbot",
  "facebookexternalhit",
  "LinkedInBot",
  "Discordbot",
  "WhatsApp",
  "TelegramBot",
  "Iframely",
  "Embedly",
] as const;

const AI_CRAWLER_AGENTS = [
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "anthropic-ai",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "PerplexityBot",
  "Perplexity-User",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "cohere-ai",
] as const;

const group = (agents: readonly string[], rules: readonly string[]) =>
  // i18n-ignore: robots.txt syntax
  [...agents.map((agent) => `User-agent: ${agent}`), ...rules].join("\n");

export const ROBOTS_TXT = `${[
  group(LINK_PREVIEW_AGENTS, [
    ...SHARED_PREVIEW_PATHS.map((path) => `Allow: ${path}`),
    "Disallow: /",
  ]),
  group(AI_CRAWLER_AGENTS, ["Disallow: /"]),
  group(
    ["*"],
    [
      "Allow: /connect/",
      ...UNINDEXED_PATHS.map((path) => `Disallow: ${path}`),
      "Disallow: /",
      "Content-Signal: search=no, ai-input=no, ai-train=no",
    ],
  ),
].join("\n\n")}\n`;

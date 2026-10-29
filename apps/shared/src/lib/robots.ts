const SHARED_PREVIEW_PATHS = [
  "/call/",
  "/connect/",
  "/og/",
  "/post/",
  "/decision/",
  "/chat/",
  "/passport/",
  "/story/",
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
  "/story/",
  "/message/",
  "/conversation/",
  "/embed/",
] as const;

const AI_READABLE_PATHS = [
  "/call/",
  "/connect/",
  "/post/",
  "/decision/",
  "/chat/",
  "/passport/",
  "/story/",
  "/message/",
  "/conversation/",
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

const AI_ASSISTANT_AGENTS = [
  "ChatGPT-User",
  "Claude-User",
  "Perplexity-User",
  "MistralAI-User",
] as const;

const AI_CRAWLER_AGENTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-SearchBot",
  "anthropic-ai",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "PerplexityBot",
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
  group(AI_ASSISTANT_AGENTS, [
    ...AI_READABLE_PATHS.map((path) => `Allow: ${path}`),
    "Disallow: /",
    "Content-Signal: search=no, ai-input=yes, ai-train=no",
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

import type { SlackWorkspaceSeed, WorkspaceChannelSeed, WorkspacePersonSeed } from "./types";
import { Array } from "effect";
import { STORY_SLACK_TEAM_ICON } from "$lib/components/slackImport/story/slackStoryFixtures";

const channel = (
  name: string,
  group: string | null,
  messages: number,
  overrides: Partial<WorkspaceChannelSeed> = {},
): WorkspaceChannelSeed => ({
  name,
  group,
  messages,
  topic: "",
  purpose: "",
  memberCount: 6 + (name.length % 9),
  isPrivate: false,
  isGeneral: false,
  isArchived: false,
  skipReason: null,
  sharedWith: [],
  ...overrides,
});

const GLOBEX_TEAM_ID = "TGLOBEX01";

const INITECH_TEAM_ID = "TINITECH1";

const GLOBEX_ICON =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><rect width='36' height='36' rx='8' fill='%230f766e'/><text x='18' y='24' font-family='sans-serif' font-size='16' font-weight='700' text-anchor='middle' fill='white'>G</text></svg>";

const ACME_CHANNELS: ReadonlyArray<WorkspaceChannelSeed> = [
  channel("general", "general", 136, {
    isGeneral: true,
    memberCount: 17,
    purpose: "Company wide announcements and questions.",
  }),
  channel("random", "social", 40, { memberCount: 17 }),
  channel("watercooler", "social", 30, { memberCount: 15 }),
  channel("eng", "engineering", 150, { purpose: "Everything we build, ship and fix." }),
  channel("eng-infra", "engineering", 60),
  channel("eng-frontend", "engineering", 55),
  channel("eng-backend", "engineering", 58),
  channel("deploys", "engineering", 45, { topic: "Green means go." }),
  channel("incidents", "incidents", 70, { topic: "Status page first, then here." }),
  channel("incident-2026-03-14-db-failover", "incidents", 25),
  channel("incident-2026-04-02-cdn-purge", "incidents", 18),
  channel("incident-2026-05-19-sso-outage", "incidents", 22),
  channel("incident-2026-06-07-queue-backlog", "incidents", 15),
  channel("incident-2026-07-22-search-lag", "incidents", 12),
  channel("incident-2026-08-11-billing-retry", "incidents", 20),
  channel("design", "design", 48, { purpose: "Work in progress, feedback and critique." }),
  channel("design-crit", "design", 30),
  channel("design-system", "design", 26),
  channel("product", "product", 44),
  channel("product-feedback", "product", 36),
  channel("roadmap", "product", 14),
  channel("sales", "sales", 28, { purpose: "Pipeline, calls and follow ups." }),
  channel("sales-emea", "sales", 16),
  channel("support", "customers", 40),
  channel("support-escalations", "customers", 24),
  channel("customer-success", "customers", 18),
  channel("ext-initech-support", "customers", 16, { sharedWith: [INITECH_TEAM_ID] }),
  channel("ext-globex-launch", "globex", 32, {
    purpose: "Launch planning with the Globex team.",
    sharedWith: [GLOBEX_TEAM_ID],
  }),
  channel("marketing", "marketing", 20),
  channel("launches", "marketing", 14),
  channel("content", "marketing", 10),
  channel("leadership", "leadership", 22, { isPrivate: true, memberCount: 5 }),
  channel("finance", "leadership", 8, { isPrivate: true, memberCount: 4 }),
  channel("legal", "leadership", 6, { isPrivate: true, memberCount: 3 }),
  channel("hiring", "people", 12),
  channel("people-ops", "people", 9),
  channel("cats", "cats", 11),
  channel("music", "music", 7),
  channel("books", "books", 5),
  channel("github-notifications", null, 0, { skipReason: "botFeed", memberCount: 4 }),
  channel("linear-updates", null, 0, { skipReason: "botFeed", memberCount: 4 }),
  channel("sentry-alerts", null, 0, { skipReason: "botFeed", memberCount: 3 }),
  channel("launch-2023", null, 0, { skipReason: "archived", isArchived: true }),
  channel("q3-offsite", null, 0, { skipReason: "empty", memberCount: 12 }),
];

const ACME_GROUPS = [
  { key: "general", name: "General", emoji: "🌀", reason: null, isGeneral: true },
  {
    key: "engineering",
    name: "Engineering",
    emoji: "🛠️",
    reason:
      "eng, eng-infra, eng-frontend, eng-backend and deploys share most members and talk about the same releases.",
    isGeneral: false,
  },
  {
    key: "incidents",
    name: "Incidents",
    emoji: "🚨",
    reason:
      "incidents plus six incident channels, one per outage. Keeping them together keeps every postmortem in one place.",
    isGeneral: false,
  },
  {
    key: "design",
    name: "Design",
    emoji: "🎨",
    reason: "Design reviews and critique happen across all three channels.",
    isGeneral: false,
  },
  {
    key: "product",
    name: "Product",
    emoji: "🧭",
    reason: "Feedback, specs and the roadmap are discussed by the same people.",
    isGeneral: false,
  },
  {
    key: "sales",
    name: "Sales",
    emoji: "📈",
    reason: "Both sales channels share a pipeline.",
    isGeneral: false,
  },
  {
    key: "customers",
    name: "Customers",
    emoji: "🤝",
    reason: "Support and success hand the same accounts back and forth.",
    isGeneral: false,
  },
  {
    key: "globex",
    name: "Globex launch",
    emoji: "🚀",
    reason: "Shared with another company, so it keeps a circle of its own.",
    isGeneral: false,
  },
  {
    key: "marketing",
    name: "Marketing",
    emoji: "📣",
    reason: "Launch planning and content live together.",
    isGeneral: false,
  },
  {
    key: "leadership",
    name: "Leadership",
    emoji: "🔒",
    reason: "leadership, finance and legal are private and have the same few members.",
    isGeneral: false,
  },
  {
    key: "people",
    name: "People",
    emoji: "🌱",
    reason: "Hiring and people ops overlap almost completely.",
    isGeneral: false,
  },
  {
    key: "social",
    name: "Water cooler",
    emoji: "☕",
    reason: "Merged random and watercooler. Both are off-topic chat for the whole team.",
    isGeneral: false,
  },
  {
    key: "cats",
    name: "Cats",
    emoji: "🐈",
    reason: "A topical social channel, kept as its own circle.",
    isGeneral: false,
  },
  {
    key: "music",
    name: "Music",
    emoji: "🎧",
    reason: "A topical social channel, kept as its own circle.",
    isGeneral: false,
  },
  {
    key: "books",
    name: "Books",
    emoji: "📚",
    reason: "A topical social channel, kept as its own circle.",
    isGeneral: false,
  },
] as const;

const person = (
  key: string,
  displayName: string,
  overrides: Partial<WorkspacePersonSeed> = {},
): WorkspacePersonSeed => ({
  key,
  displayName,
  realName: displayName,
  title: "",
  email: `${key}@acme.com`,
  isAdmin: false,
  isGuest: false,
  isBot: false,
  matchedMember: false,
  matchedUser: false,
  tz: "Europe/Dublin",
  ...overrides,
});

export const ACME_PEOPLE: ReadonlyArray<WorkspacePersonSeed> = [
  person("maya", "Maya Chen", { title: "Founder", isAdmin: true, matchedMember: true }),
  person("omar", "Omar Haddad", { title: "CTO", isAdmin: true, matchedMember: true }),
  person("priya", "Priya Raman", { title: "Staff engineer" }),
  person("jonas", "Jonas Weber", { title: "Infrastructure", tz: "Europe/Berlin" }),
  person("aiko", "Aiko Tanaka", { title: "Product designer", tz: "Asia/Tokyo" }),
  person("diego", "Diego Alvarez", { title: "Frontend", matchedUser: true }),
  person("fatima", "Fatima Zahra", { title: "Contract copywriter", isGuest: true }),
  person("liam", "Liam O'Connor", { title: "Account executive" }),
  person("sofia", "Sofia Rossi", { title: "Support lead", tz: "Europe/Rome" }),
  person("kwame", "Kwame Mensah", { title: "Backend" }),
  person("hannah", "Hannah Kim", { title: "Customer success" }),
  person("mateo", "Mateo Silva", { title: "Sales, EMEA", email: null }),
  person("elif", "Elif Demir", { title: "Design systems", tz: "Europe/Istanbul" }),
  person("noah", "Noah Fischer", { title: "Agency partner", isGuest: true, email: null }),
  person("chloe", "Chloe Martin", { title: "Marketing" }),
  person("ravi", "Ravi Patel", { title: "Data" }),
  person("zoe", "Zoe Adams", { title: "People ops" }),
  person("github", "GitHub", { isBot: true, email: null }),
  person("linear", "Linear", { isBot: true, email: null }),
  person("notion", "Notion", { isBot: true, email: null }),
];

export const ACME_WORKSPACE: SlackWorkspaceSeed = {
  teamId: "TACME0001",
  teamName: "Acme",
  teamDomain: "acme",
  emailDomain: "acme.com",
  iconUrl: STORY_SLACK_TEAM_ICON,
  channels: ACME_CHANNELS,
  sharedTeams: [
    { teamId: GLOBEX_TEAM_ID, name: "Globex", iconUrl: GLOBEX_ICON },
    { teamId: INITECH_TEAM_ID, name: "Initech", iconUrl: null },
  ],
  groups: ACME_GROUPS,
  people: ACME_PEOPLE,
  customEmojiCount: 38,
  customEmojiSkipped: 2,
  bookmarks: 14,
  threadsTotal: 187,
  repliesTotal: 642,
  conversationsPromoted: 23,
  filesTotal: 64,
  detectedIntegrations: [
    { slug: "github", name: "GitHub", source: "bot" },
    { slug: "linear", name: "Linear", source: "bot" },
    { slug: "notion", name: "Notion", source: "log" },
  ],
  snapshotMs: 1500,
  proposalMs: 2500,
};

const LARGE_TEAMS = [
  "eng",
  "infra",
  "data",
  "design",
  "product",
  "sales",
  "support",
  "marketing",
  "finance",
  "legal",
  "people",
  "security",
  "mobile",
  "growth",
  "partners",
] as const;

const LARGE_FIRST_NAMES = ["Ada", "Ben", "Cara", "Dev", "Eli", "Fay", "Gus", "Hana", "Ivo", "Juno"];

const LARGE_LAST_NAMES = ["Park", "Nolan", "Okafor", "Reyes", "Sato", "Varga", "Wolff", "Young"];

export const largeWorkspace = (): SlackWorkspaceSeed => {
  const channels = Array.makeBy(300, (index) => {
    const team = LARGE_TEAMS[index % LARGE_TEAMS.length] ?? "eng";
    const serial = Math.floor(index / LARGE_TEAMS.length);
    const name = serial === 0 ? team : `${team}-${serial}`;

    if (index === 0)
      return channel("general", "general", 90, { isGeneral: true, memberCount: 400 });
    if (index % 23 === 0)
      return channel(name, null, 0, { skipReason: "archived", isArchived: true });
    if (index % 31 === 0) return channel(`${name}-alerts`, null, 0, { skipReason: "botFeed" });

    return channel(name, team, 2 + (index % 7), { memberCount: 8 + (index % 40) });
  });
  const people = Array.makeBy(400, (index) =>
    person(
      `teammate${index}`,
      `${LARGE_FIRST_NAMES[index % LARGE_FIRST_NAMES.length]} ${LARGE_LAST_NAMES[index % LARGE_LAST_NAMES.length]} ${index + 1}`,
      {
        matchedMember: index < 3,
        isGuest: index % 19 === 0,
        email: index % 13 === 0 ? null : `teammate${index}@acme.com`,
      },
    ),
  );

  return {
    ...ACME_WORKSPACE,
    channels,
    people,
    groups: [
      ACME_GROUPS[0],
      ...Array.map(LARGE_TEAMS, (team) => ({
        key: team,
        name: `${team.charAt(0).toUpperCase()}${team.slice(1)}`,
        emoji: "💬",
        reason: `Every ${team} channel shares the same core members.`,
        isGeneral: false,
      })),
    ],
    customEmojiCount: 212,
    threadsTotal: 1840,
    repliesTotal: 6020,
    conversationsPromoted: 96,
    filesTotal: 410,
    snapshotMs: 4000,
    proposalMs: 7000,
  };
};

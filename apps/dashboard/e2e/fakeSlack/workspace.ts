import { Array, Option, pipe } from "effect";

const ALL_MEMBERS = ["U_ADA", "U_GRACE", "U_LINUS", "U_MARGARET"];

const CREATED_AT = 1_704_067_200;

const HOUR_SECONDS = 3600;

const DAY_SECONDS = 86_400;

export const FAKE_SLACK_CHANNELS = [
  { id: "C_GENERAL", name: "general", is_general: true, members: ALL_MEMBERS },
  { id: "C_ENGINEERING", name: "engineering", members: ["U_ADA", "U_LINUS"] },
  { id: "C_DESIGN", name: "design", members: ["U_GRACE", "U_MARGARET"] },
  { id: "C_INCIDENT_JAN", name: "incident-2026-01", members: ["U_ADA", "U_GRACE"] },
  { id: "C_INCIDENT_FEB", name: "incident-2026-02", members: ["U_ADA", "U_LINUS"] },
  { id: "C_OLD_LAUNCH", name: "old-launch", is_archived: true, members: [] },
  { id: "C_DEPLOYS", name: "deploys", members: ["U_LINUS"] },
  { id: "C_GITHUB", name: "github", members: ["U_ADA", "U_GITHUB"] },
  {
    id: "C_INCIDENTS",
    name: "incidents",
    members: ["U_ADA", "U_GRACE", "U_LINUS"],
    purpose: { value: "Alerts from PagerDuty and how we handle them" },
  },
  { id: "C_BOOK_CLUB", name: "book-club", members: ["U_GRACE", "U_LINUS"] },
].map((channel) => ({
  is_archived: false,
  is_general: false,
  is_private: false,
  is_member: true,
  num_members: channel.members.length,
  created: CREATED_AT,
  topic: { value: "" },
  purpose: { value: `Where #${channel.name} happens` },
  ...channel,
}));

const person = (id: string, name: string, email: string) => ({
  id,
  name: name.toLowerCase(),
  real_name: name,
  deleted: false,
  is_bot: false,
  is_admin: false,
  is_restricted: false,
  is_ultra_restricted: false,
  tz: "Europe/London",
  profile: { email, display_name: name, real_name: name, title: "" },
});

const githubApp = person("U_GITHUB", "GitHub", "");

export const FAKE_SLACK_USERS = [
  person("U_ADA", "Ada Lovelace", "ada@fake-slack.test"),
  person("U_GRACE", "Grace Hopper", "grace@fake-slack.test"),
  person("U_LINUS", "Linus Pauling", "linus@fake-slack.test"),
  {
    ...person("U_MARGARET", "Margaret Hamilton", "margaret@fake-slack.test"),
    is_restricted: true,
  },
  { ...person("U_DEPLOYBOT", "Deploy Bot", ""), is_bot: true },
  { ...person("U_GONE", "Gone Person", "gone@fake-slack.test"), deleted: true },
  { ...person("USLACKBOT", "Slackbot", ""), is_bot: true },
  {
    ...githubApp,
    is_bot: true,
    profile: { ...githubApp.profile, bot_id: "B_GITHUB", api_app_id: "A_GITHUB" },
  },
];

interface FakeSlackAuthor {
  readonly user: string;
  readonly username: string;
  readonly bot_id?: string;
  readonly subtype?: string;
}

export interface FakeSlackMessage extends FakeSlackAuthor {
  readonly type: "message";
  readonly ts: string;
  readonly text: string;
  readonly channel: { readonly id: string; readonly name: string };
}

const human = (user: string, username: string) => ({ user, username });

const webhook = (username: string, botId: string) => ({
  user: "",
  username,
  bot_id: botId,
  subtype: "bot_message",
});

const ADA = human("U_ADA", "ada lovelace");

const GRACE = human("U_GRACE", "grace hopper");

const LINUS = human("U_LINUS", "linus pauling");

const MARGARET = human("U_MARGARET", "margaret hamilton");

const GITHUB_ACTIONS = webhook("GitHub Actions", "B_GITHUB_ACTIONS");

const VERCEL = webhook("Vercel", "B_VERCEL");

const PAGERDUTY = webhook("PagerDuty", "B_PAGERDUTY");

const GITHUB_APP = { user: "U_GITHUB", username: "github", bot_id: "B_GITHUB" };

interface ChannelActivity {
  readonly channel: string;
  readonly authors: Array.NonEmptyReadonlyArray<FakeSlackAuthor>;
  readonly count: number;
  readonly newestSecondsAgo: number;
  readonly spanSeconds: number;
}

const RECENT = { newestSecondsAgo: HOUR_SECONDS, spanSeconds: 20 * DAY_SECONDS };

const CHANNEL_ACTIVITY: ReadonlyArray<ChannelActivity> = [
  { channel: "general", authors: [ADA, GRACE, LINUS, MARGARET], count: 240, ...RECENT },
  { channel: "engineering", authors: [ADA, LINUS], count: 96, ...RECENT },
  { channel: "design", authors: [GRACE, MARGARET], count: 18, ...RECENT },
  { channel: "incident-2026-02", authors: [ADA, LINUS], count: 2, ...RECENT },
  { channel: "deploys", authors: [GITHUB_ACTIONS, VERCEL], count: 12, ...RECENT },
  {
    channel: "github",
    authors: Array.append(Array.replicate(GITHUB_APP, 11), ADA),
    count: 12,
    ...RECENT,
  },
  {
    channel: "incidents",
    authors: [PAGERDUTY, ADA, PAGERDUTY, GRACE, PAGERDUTY, LINUS],
    count: 12,
    ...RECENT,
  },
  {
    channel: "book-club",
    authors: [GRACE, LINUS],
    count: 4,
    newestSecondsAgo: 200 * DAY_SECONDS,
    spanSeconds: 30 * DAY_SECONDS,
  },
];

const channelId = (name: string) =>
  pipe(
    Array.findFirst(FAKE_SLACK_CHANNELS, (channel) => channel.name === name),
    Option.map(({ id }) => id),
    Option.getOrElse(() => name),
  );

export const seedFakeSlackMessages = (nowSeconds: number) =>
  Array.flatMap(CHANNEL_ACTIVITY, (activity, channelIndex) => {
    const channel = { id: channelId(activity.channel), name: activity.channel };
    const step = Math.floor(activity.spanSeconds / activity.count);

    return Array.makeBy(activity.count, (index) => {
      const seconds = nowSeconds - activity.newestSecondsAgo - index * step;
      const fraction = String(channelIndex * 1000 + index).padStart(6, "0");

      return {
        ...Array.unsafeGet(activity.authors, index % activity.authors.length),
        type: "message",
        ts: `${seconds}.${fraction}`,
        text: "",
        channel,
      } satisfies FakeSlackMessage;
    });
  });

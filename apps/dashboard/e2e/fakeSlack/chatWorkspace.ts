import type { FakeSlackMessage } from "./workspace";
import { Array, Option, pipe } from "effect";

export const FAKE_SLACK_CHAT_TEAM = {
  id: "T_FAKE_CHAT",
  name: "Fake Chat Slack",
  domain: "fake-chat-slack",
};

export const FAKE_SLACK_CHAT_CODE = "fake-code-chat";

export const FAKE_SLACK_CHAT_TOKEN_SUFFIX = "-chat";

export const FAKE_SLACK_NEXT_IMPORT_PATH = "/__e2e/next-import";

const PEOPLE = ["U_ADA", "U_GRACE", "U_LINUS", "U_MARGARET"];

const CREATED_AT = 1_704_067_200;

const HOUR_SECONDS = 3600;

const DAY_SECONDS = 86_400;

export const FAKE_SLACK_CHAT_CHANNEL_IDS = {
  general: "C_CHAT_GENERAL",
  engineering: "C_CHAT_ENGINEERING",
  random: "C_CHAT_RANDOM",
  announcements: "C_CHAT_ANNOUNCEMENTS",
  productNews: "C_CHAT_PRODUCT_NEWS",
  allHands: "C_CHAT_ALL_HANDS",
  design: "C_CHAT_DESIGN",
  incident: "C_CHAT_INCIDENT",
} as const;

export const FAKE_SLACK_CHAT_INCIDENT_NAME = "incident-checkout-outage";

const { general, engineering, random, announcements, productNews, allHands, design, incident } =
  FAKE_SLACK_CHAT_CHANNEL_IDS;

export const FAKE_SLACK_CHAT_CHANNELS = [
  { id: general, name: "general", is_general: true, members: PEOPLE },
  { id: engineering, name: "engineering", members: ["U_ADA", "U_GRACE", "U_LINUS"] },
  { id: random, name: "random", members: PEOPLE },
  {
    id: announcements,
    name: "announcements",
    members: PEOPLE,
    purpose: { value: "Company news. Replies go in the thread." },
    properties: { posting_restricted_to: { type: ["admin"] } },
  },
  {
    id: productNews,
    name: "product-news",
    members: PEOPLE,
    purpose: { value: "What shipped and what is next" },
  },
  { id: allHands, name: "all-hands", members: PEOPLE },
  { id: design, name: "design", members: ["U_GRACE", "U_MARGARET"] },
  {
    id: incident,
    name: FAKE_SLACK_CHAT_INCIDENT_NAME,
    is_archived: true,
    members: ["U_ADA", "U_LINUS"],
    purpose: { value: "Checkout errors after the Tuesday deploy" },
  },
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

interface ChatActivity {
  readonly channelId: string;
  readonly authors: Array.NonEmptyReadonlyArray<string>;
  readonly count: number;
  readonly newestSecondsAgo: number;
  readonly spanSeconds: number;
}

const RECENT = { newestSecondsAgo: HOUR_SECONDS, spanSeconds: 20 * DAY_SECONDS };

const CHAT_ACTIVITY: ReadonlyArray<ChatActivity> = [
  {
    channelId: general,
    authors: ["U_ADA", "U_GRACE", "U_LINUS", "U_MARGARET"],
    count: 120,
    ...RECENT,
  },
  { channelId: engineering, authors: ["U_ADA", "U_LINUS", "U_GRACE"], count: 90, ...RECENT },
  { channelId: random, authors: ["U_GRACE", "U_LINUS", "U_MARGARET"], count: 40, ...RECENT },
  { channelId: announcements, authors: ["U_ADA"], count: 6, ...RECENT },
  { channelId: productNews, authors: ["U_GRACE"], count: 4, ...RECENT },
  { channelId: allHands, authors: ["U_ADA", "U_GRACE", "U_LINUS"], count: 18, ...RECENT },
  { channelId: design, authors: ["U_GRACE", "U_MARGARET"], count: 16, ...RECENT },
  {
    channelId: incident,
    authors: ["U_ADA", "U_LINUS"],
    count: 9,
    newestSecondsAgo: 30 * DAY_SECONDS,
    spanSeconds: 2 * HOUR_SECONDS,
  },
];

const usernameOf = (userId: string) => userId.replace(/^U_/u, "").toLowerCase();

const channelNamed = (channelId: string) =>
  pipe(
    Array.findFirst(FAKE_SLACK_CHAT_CHANNELS, ({ id }) => id === channelId),
    Option.map(({ name }) => name),
    Option.getOrElse(() => channelId),
  );

export const seedFakeSlackChatMessages = (nowSeconds: number) =>
  Array.flatMap(CHAT_ACTIVITY, (activity, channelIndex) => {
    const channel = { id: activity.channelId, name: channelNamed(activity.channelId) };
    const step = Math.floor(activity.spanSeconds / activity.count);

    return Array.makeBy(activity.count, (index) => {
      const user = Array.unsafeGet(activity.authors, index % activity.authors.length);
      const seconds = nowSeconds - activity.newestSecondsAgo - index * step;

      return {
        user,
        username: usernameOf(user),
        type: "message",
        ts: `${seconds}.${String(channelIndex * 1000 + index).padStart(6, "0")}`,
        text: "",
        channel,
      } satisfies FakeSlackMessage;
    });
  });

export const isFakeSlackChatToken = (token: string | undefined) =>
  token?.endsWith(FAKE_SLACK_CHAT_TOKEN_SUFFIX) ?? false;

interface ChatMethodOptions {
  readonly method: string;
  readonly params: Map<string, string>;
  readonly token: string | undefined;
}

const CHAT_METHODS: Readonly<Record<string, (params: Map<string, string>) => unknown>> = {
  "team.info": () => ({
    ok: true,
    team: { ...FAKE_SLACK_CHAT_TEAM, email_domain: "", icon: { image_default: true } },
  }),
  "conversations.list": () => ({
    ok: true,
    channels: FAKE_SLACK_CHAT_CHANNELS,
    response_metadata: { next_cursor: "" },
  }),
  "conversations.members": (params) => ({
    ok: true,
    members: pipe(
      Array.findFirst(FAKE_SLACK_CHAT_CHANNELS, ({ id }) => id === params.get("channel")),
      Option.match({ onNone: () => [], onSome: ({ members }) => members }),
    ),
    response_metadata: { next_cursor: "" },
  }),
  "bookmarks.list": () => ({ ok: true, bookmarks: [] }),
};

export const fakeSlackChatMethod = ({ method, params, token }: ChatMethodOptions) =>
  isFakeSlackChatToken(token) ? CHAT_METHODS[method]?.(params) : undefined;

const DEFAULT_IMPORT_CODE = "fake-code";

interface FakeSlackTeam {
  readonly id: string;
  readonly name: string;
}

export const fakeSlackImportIdentity = (code: string | undefined, defaultTeam: FakeSlackTeam) =>
  code === FAKE_SLACK_CHAT_CODE
    ? { suffix: FAKE_SLACK_CHAT_TOKEN_SUFFIX, team: FAKE_SLACK_CHAT_TEAM }
    : { suffix: "", team: defaultTeam };

export const createFakeSlackImportSwitch = () => {
  const next = { chat: false };

  return {
    select: (workspace: string | null) => {
      next.chat = workspace === "chat";

      return { ok: true, workspace: next.chat ? "chat" : "default" };
    },
    code: () => {
      const code = next.chat ? FAKE_SLACK_CHAT_CODE : DEFAULT_IMPORT_CODE;

      next.chat = false;

      return code;
    },
  };
};

export const useFakeSlackChatWorkspace = async () => {
  await fetch(`${process.env.SLACK_API_BASE_URL}${FAKE_SLACK_NEXT_IMPORT_PATH}?workspace=chat`);
};

import type { ExportZipContents, ExportZipDayFile } from "@reintersect/slack-export/testing";
import { Array, Order, pipe, Record } from "effect";
import {
  FAKE_SLACK_CHAT_CHANNEL_IDS,
  FAKE_SLACK_CHAT_CHANNELS,
  FAKE_SLACK_CHAT_INCIDENT_NAME,
  FAKE_SLACK_CHAT_TEAM,
} from "./chatWorkspace";
import { FAKE_SLACK_USERS } from "./workspace";

const DAY_SECONDS = 86_400;

const MINUTE_SECONDS = 60;

const ADA = "U_ADA";

const GRACE = "U_GRACE";

const LINUS = "U_LINUS";

const MARGARET = "U_MARGARET";

export const FAKE_SLACK_CHAT_WINDOW_DAYS = 90;

export const FAKE_SLACK_CHAT_OLD_THREAD = "Are we moving the staging cluster this quarter?";

export const FAKE_SLACK_CHAT_OUTSIDE_WINDOW = [
  "Spring planning notes are in the wiki",
  "Reminder: on-call rota changes next week",
];

interface ExportFields {
  readonly [field: string]: unknown;
}

interface ExportLine {
  readonly folder: string;
  readonly seconds: number;
  readonly message: ExportFields;
}

interface LineOptions {
  readonly folder: string;
  readonly daysAgo: number;
  readonly minute: number;
  readonly user: string;
  readonly text: string;
  readonly extra?: ExportFields;
}

interface Timeline {
  readonly at: (daysAgo: number, minute: number) => number;
  readonly ts: (daysAgo: number, minute: number) => string;
  readonly line: (options: LineOptions) => ExportLine;
}

const timeline = (nowSeconds: number): Timeline => {
  const today = Math.floor(nowSeconds / DAY_SECONDS) * DAY_SECONDS;
  const at = (daysAgo: number, minute: number) =>
    today - daysAgo * DAY_SECONDS + minute * MINUTE_SECONDS;
  const ts = (daysAgo: number, minute: number) =>
    `${at(daysAgo, minute)}.${String(minute).padStart(6, "0")}`;

  return {
    at,
    ts,
    line: ({ folder, daysAgo, minute, user, text, extra = {} }) => ({
      folder,
      seconds: at(daysAgo, minute),
      message: { type: "message", user, ts: ts(daysAgo, minute), text, ...extra },
    }),
  };
};

type Said = readonly [user: string, text: string];

interface ChatterOptions {
  readonly folder: string;
  readonly daysAgo: number;
  readonly startMinute: number;
  readonly said: ReadonlyArray<Said>;
}

const chatter = ({ line }: Timeline, { folder, daysAgo, startMinute, said }: ChatterOptions) =>
  Array.map(said, ([user, text], index) =>
    line({ folder, daysAgo, minute: startMinute + index * 2, user, text }),
  );

interface ThreadOptions {
  readonly folder: string;
  readonly parent: { readonly daysAgo: number; readonly minute: number } & {
    readonly user: string;
    readonly text: string;
  };
  readonly replies: ReadonlyArray<{
    readonly daysAgo: number;
    readonly minute: number;
    readonly user: string;
    readonly text: string;
  }>;
}

const thread = ({ line, ts }: Timeline, { folder, parent, replies }: ThreadOptions) => {
  const threadTs = ts(parent.daysAgo, parent.minute);

  return [
    line({
      folder,
      ...parent,
      extra: {
        thread_ts: threadTs,
        reply_count: replies.length,
        reply_users: Array.dedupe(Array.map(replies, ({ user }) => user)),
      },
    }),
    ...Array.map(replies, (reply) =>
      line({ folder, ...reply, extra: { thread_ts: threadTs, parent_user_id: parent.user } }),
    ),
  ];
};

const generalLines = (time: Timeline) =>
  Array.flatMap([3, 2, 1], (daysAgo) =>
    chatter(time, {
      folder: "general",
      daysAgo,
      startMinute: 540,
      said: [
        [ADA, "Morning all, the coffee machine is fixed"],
        [GRACE, "Finally"],
        [LINUS, "Who broke it this time?"],
        [MARGARET, "Not me"],
        [ADA, "It was Linus"],
        [LINUS, "Allegedly"],
      ],
    }),
  );

const engineeringLines = (time: Timeline) => [
  ...thread(time, {
    folder: "engineering",
    parent: { daysAgo: 2, minute: 600, user: ADA, text: "Should we cut the release today?" },
    replies: [
      { daysAgo: 2, minute: 612, user: GRACE, text: "Yes, after the smoke tests pass" },
      { daysAgo: 2, minute: 640, user: LINUS, text: "Smoke tests are green" },
    ],
  }),
  time.line({
    folder: "engineering",
    daysAgo: 2,
    minute: 650,
    user: LINUS,
    text: `Deploying <@${GRACE}>'s fix now`,
    extra: { reactions: [{ name: "eyes", users: [GRACE, ADA], count: 2 }] },
  }),
  time.line({
    folder: "engineering",
    daysAgo: 2,
    minute: 700,
    user: GRACE,
    text: "Release notes are in the doc",
    extra: { edited: { user: GRACE, ts: time.ts(2, 705) } },
  }),
  ...chatter(time, {
    folder: "engineering",
    daysAgo: 1,
    startMinute: 600,
    said: [
      [ADA, "Is staging down for anyone else?"],
      [LINUS, "Yes, the migration is running"],
      [GRACE, "How long does it take?"],
      [LINUS, "About ten minutes"],
      [ADA, "OK, I will wait"],
      [GRACE, "Same"],
      [LINUS, "Done, staging is back"],
      [ADA, "Thanks"],
      [GRACE, "Confirmed on my side"],
      [LINUS, "Closing the ticket"],
    ],
  }),
  ...thread(time, {
    folder: "engineering",
    parent: { daysAgo: 92, minute: 600, user: ADA, text: FAKE_SLACK_CHAT_OLD_THREAD },
    replies: [
      {
        daysAgo: 80,
        minute: 620,
        user: LINUS,
        text: "We did it last sprint, the runbook is updated",
      },
    ],
  }),
  ...Array.map(FAKE_SLACK_CHAT_OUTSIDE_WINDOW, (text, index) =>
    time.line({ folder: "engineering", daysAgo: 100 - index * 5, minute: 600, user: GRACE, text }),
  ),
];

const announcementLines = (time: Timeline) =>
  Array.flatMap(
    [
      "Offsite is booked for the first week of November",
      "Welcome Margaret, joining design on Monday",
      "Payroll moves to the 25th from this month",
      "Security training is due by Friday",
      "The office is closed on the bank holiday",
      "Quarterly review notes are published",
    ],
    (text, index) =>
      thread(time, {
        folder: "announcements",
        parent: { daysAgo: 3 + index * 3, minute: 540, user: ADA, text },
        replies: [
          {
            daysAgo: 3 + index * 3,
            minute: 560,
            user: index % 2 === 0 ? GRACE : LINUS,
            text: "Thanks for the heads up",
          },
        ],
      }),
  );

const productNewsLines = (time: Timeline) =>
  Array.map(
    [
      "Shipped: saved searches",
      "Shipped: faster exports",
      "Next up: bulk edit",
      "Shipped: new onboarding checklist",
    ],
    (text, index) =>
      time.line({ folder: "product-news", daysAgo: 2 + index * 7, minute: 660, user: GRACE, text }),
  );

const incidentLines = (time: Timeline) => [
  ...chatter(time, {
    folder: FAKE_SLACK_CHAT_INCIDENT_NAME,
    daysAgo: 30,
    startMinute: 780,
    said: [
      [ADA, "Checkout is throwing 500s since the deploy"],
      [LINUS, "Looking at the orders service"],
      [ADA, "Error rate is at 12 percent"],
      [LINUS, "Rolling back"],
      [ADA, "Error rate is dropping"],
      [LINUS, "Rollback done"],
    ],
  }),
  time.line({
    folder: FAKE_SLACK_CHAT_INCIDENT_NAME,
    daysAgo: 30,
    minute: 800,
    user: ADA,
    text: "Resolved. Root cause: a missing index on orders.",
    extra: { pinned_to: [FAKE_SLACK_CHAT_CHANNEL_IDS.incident] },
  }),
];

const smallTalk = (time: Timeline) => [
  ...chatter(time, {
    folder: "all-hands",
    daysAgo: 4,
    startMinute: 840,
    said: [
      [ADA, "Slides for today are in the drive"],
      [GRACE, "Can we move the demo first?"],
      [LINUS, "Fine by me"],
      [ADA, "Demo first then"],
      [GRACE, "Thanks"],
      [LINUS, "Recording link please?"],
      [ADA, "Posting it after the call"],
      [GRACE, "Great session"],
      [LINUS, "Agreed"],
      [ADA, "Recording is up"],
    ],
  }),
  ...chatter(time, {
    folder: "design",
    daysAgo: 5,
    startMinute: 600,
    said: Array.flatMap(
      Array.range(1, 6),
      (round): ReadonlyArray<Said> => [
        [GRACE, `Round ${round}: new checkout mock is in Figma`],
        [MARGARET, `Round ${round}: spacing on the summary card looks off`],
      ],
    ),
  }),
  ...chatter(time, {
    folder: "random",
    daysAgo: 1,
    startMinute: 720,
    said: [
      [GRACE, "Lunch?"],
      [LINUS, "Noodles"],
      [MARGARET, "In"],
      [GRACE, "Leaving in five"],
      [LINUS, "Wait for me"],
      [MARGARET, "Too slow"],
      [GRACE, "We saved you a seat"],
      [LINUS, "Heroes"],
    ],
  }),
];

const bySeconds = Order.mapInput(Order.number, ({ seconds }: ExportLine) => seconds);

const dayFiles = (lines: ReadonlyArray<ExportLine>): ReadonlyArray<ExportZipDayFile> =>
  pipe(
    Array.groupBy(
      lines,
      ({ folder, seconds }) => `${folder}/${new Date(seconds * 1000).toISOString().slice(0, 10)}`,
    ),
    Record.toEntries,
    Array.map(([key, group]) => {
      const [folder = "", date = ""] = key.split("/");

      return {
        folder,
        date,
        messages: Array.map(Array.sort(group, bySeconds), ({ message }) => message),
      };
    }),
  );

export const fakeSlackChatExport = (nowSeconds: number): ExportZipContents => {
  const time = timeline(nowSeconds);

  return {
    channels: Array.map(
      FAKE_SLACK_CHAT_CHANNELS,
      ({ is_member: _isMember, num_members: _count, is_private: _private, ...channel }) => channel,
    ),
    users: Array.map(FAKE_SLACK_USERS, (user) => ({ ...user, team_id: FAKE_SLACK_CHAT_TEAM.id })),
    dayFiles: dayFiles([
      ...generalLines(time),
      ...engineeringLines(time),
      ...announcementLines(time),
      ...productNewsLines(time),
      ...incidentLines(time),
      ...smallTalk(time),
    ]),
  };
};

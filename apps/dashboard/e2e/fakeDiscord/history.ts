import type { FakeDiscordUser } from "./guild";
import { snowflakeToMs } from "@reintersect/discord-export";
import { Array, Option } from "effect";
import {
  FAKE_DISCORD_BOTS,
  FAKE_DISCORD_CHANNELS,
  FAKE_DISCORD_EMOJI,
  FAKE_DISCORD_HELP_TAGS,
  FAKE_DISCORD_PEOPLE,
  FAKE_DISCORD_WEBHOOK,
} from "./guild";
import {
  FAKE_DISCORD_PNG,
  type FakeDiscordMessage,
  type FakeDiscordThread,
  snowflakeAt,
  wireMessage,
  wireReaction,
  wireThread,
} from "./wire";

const MINUTE_MS = 60_000;

const HOUR_MS = 60 * MINUTE_MS;

const DAY_MS = 24 * HOUR_MS;

const THREAD_SEQUENCE = 800_000;

const MOMENT_SEQUENCE = 900_000;

const { ada, grace, linus, margaret } = FAKE_DISCORD_PEOPLE;

const { engineering, help } = FAKE_DISCORD_CHANNELS;

interface ChannelActivity {
  readonly channelId: string;
  readonly name: string;
  readonly authors: Array.NonEmptyReadonlyArray<FakeDiscordUser>;
  readonly count: number;
  readonly newestAgoMs: number;
  readonly spanMs: number;
}

const RECENT = { newestAgoMs: HOUR_MS, spanMs: 20 * DAY_MS };

const CHANNEL_ACTIVITY: ReadonlyArray<ChannelActivity> = [
  {
    channelId: FAKE_DISCORD_CHANNELS.general,
    name: "general",
    authors: [ada, grace, linus, margaret],
    count: 140,
    ...RECENT,
  },
  {
    channelId: engineering,
    name: "engineering",
    authors: [ada, linus, grace],
    count: 24,
    ...RECENT,
  },
  {
    channelId: FAKE_DISCORD_CHANNELS.announcements,
    name: "announcements",
    authors: [ada],
    count: 4,
    ...RECENT,
  },
  {
    channelId: FAKE_DISCORD_CHANNELS.leads,
    name: "leads",
    authors: [ada, grace],
    count: 8,
    ...RECENT,
  },
  {
    channelId: FAKE_DISCORD_CHANNELS.deploys,
    name: "deploys",
    authors: [FAKE_DISCORD_WEBHOOK],
    count: 12,
    ...RECENT,
  },
  {
    channelId: FAKE_DISCORD_CHANNELS.bookClub,
    name: "book-club",
    authors: [grace, linus],
    count: 4,
    newestAgoMs: 200 * DAY_MS,
    spanMs: 30 * DAY_MS,
  },
];

const channelMessages = (nowMs: number) =>
  Array.flatMap(CHANNEL_ACTIVITY, (activity, channelIndex) => {
    const step = Math.floor(activity.spanMs / activity.count);

    return Array.makeBy(activity.count, (index) => {
      const author = Array.unsafeGet(activity.authors, index % activity.authors.length);
      const isWebhook = author.id === FAKE_DISCORD_WEBHOOK.id;

      return wireMessage({
        id: snowflakeAt(nowMs - activity.newestAgoMs - index * step, channelIndex * 1000 + index),
        channelId: activity.channelId,
        author,
        content: isWebhook
          ? `Deployed main to production (build ${activity.count - index})`
          : `${activity.name} note ${activity.count - index}`,
        webhook_id: isWebhook ? FAKE_DISCORD_WEBHOOK.id : null,
      });
    });
  });

type Line = readonly [FakeDiscordUser, string];

interface ThreadRepliesOptions {
  readonly threadId: string;
  readonly lines: ReadonlyArray<Line>;
  readonly spacingMs: number;
}

const threadReplies = ({ threadId, lines, spacingMs }: ThreadRepliesOptions) =>
  Array.map(lines, ([author, content], index) =>
    wireMessage({
      id: snowflakeAt(snowflakeToMs(threadId) + (index + 1) * spacingMs, THREAD_SEQUENCE + index),
      channelId: threadId,
      author,
      content,
    }),
  );

const releasePlan = (nowMs: number) => {
  const id = snowflakeAt(nowMs - 2 * DAY_MS, MOMENT_SEQUENCE);
  const startedMs = snowflakeToMs(id);
  const starter = wireMessage({
    id,
    channelId: engineering,
    author: ada,
    content: "Release plan for v2: freeze Thursday, ship Friday",
    pinned: true,
    thread: { id, name: "Release plan" },
  });
  const inThread = [
    wireMessage({
      id: snowflakeAt(startedMs + 1000, THREAD_SEQUENCE),
      channelId: id,
      author: ada,
      type: 21,
      message_reference: { type: 0, message_id: id, channel_id: engineering },
    }),
    ...threadReplies({
      threadId: id,
      lines: [
        [grace, "Cut it after the smoke tests"],
        [linus, "Smoke tests are green"],
      ],
      spacingMs: 30 * MINUTE_MS,
    }),
  ];
  return {
    messages: [starter, ...inThread],
    threads: [
      wireThread({
        id,
        type: 11,
        parentId: engineering,
        name: "Release plan",
        owner: ada,
        messages: inThread,
        archivedAtMs: Option.none(),
      }),
    ],
  };
};

const hiring = (nowMs: number) => {
  const id = snowflakeAt(nowMs - 6 * DAY_MS, MOMENT_SEQUENCE + 1);
  const messages = threadReplies({
    threadId: id,
    lines: [
      [ada, "We should hire a designer this quarter"],
      [grace, "Agreed, I will draft the role"],
    ],
    spacingMs: HOUR_MS,
  });

  return {
    messages,
    threads: [
      wireThread({
        id,
        type: 12,
        parentId: engineering,
        name: "Hiring",
        owner: ada,
        messages,
        archivedAtMs: Option.some(nowMs - 5 * DAY_MS),
      }),
    ],
  };
};

interface ForumPostSpec {
  readonly agoMs: number;
  readonly title: string;
  readonly opener: Line;
  readonly replies: ReadonlyArray<Line>;
  readonly archivedAgoMs: Option.Option<number>;
  readonly tag: string;
}

const FORUM_POSTS: ReadonlyArray<ForumPostSpec> = [
  {
    agoMs: 2 * DAY_MS + 3 * HOUR_MS,
    title: "Cannot log in",
    opener: [margaret, "I cannot log in since this morning"],
    replies: [
      [ada, "Try clearing your cookies"],
      [margaret, "That worked, thanks"],
    ],
    archivedAgoMs: Option.none(),
    tag: FAKE_DISCORD_HELP_TAGS.bug,
  },
  {
    agoMs: 9 * DAY_MS,
    title: "Dark mode please",
    opener: [linus, "Could we get a dark mode?"],
    replies: [[grace, "It is on the roadmap"]],
    archivedAgoMs: Option.some(3 * DAY_MS),
    tag: FAKE_DISCORD_HELP_TAGS.idea,
  },
  {
    agoMs: 12 * DAY_MS,
    title: "Export to CSV",
    opener: [margaret, "Can I export the members list to CSV?"],
    replies: [[ada, "Yes, from the settings page"]],
    archivedAgoMs: Option.some(6 * DAY_MS),
    tag: FAKE_DISCORD_HELP_TAGS.idea,
  },
];

const forumPosts = (nowMs: number) =>
  Array.map(FORUM_POSTS, (post, index) => {
    const id = snowflakeAt(nowMs - post.agoMs, MOMENT_SEQUENCE + 10 + index);
    const [author, content] = post.opener;
    const messages = [
      wireMessage({ id, channelId: id, author, content }),
      ...threadReplies({ threadId: id, lines: post.replies, spacingMs: 20 * MINUTE_MS }),
    ];
    const thread = wireThread({
      id,
      type: 11,
      parentId: help,
      name: post.title,
      owner: author,
      messages,
      archivedAtMs: Option.map(post.archivedAgoMs, (agoMs) => nowMs - agoMs),
      appliedTags: [post.tag],
    });

    return { messages, thread };
  });

interface SeedFakeDiscordHistoryOptions {
  readonly nowMs: number;
  readonly cdnBaseUrl: string;
}

const engineeringMoments = ({ nowMs, cdnBaseUrl }: SeedFakeDiscordHistoryOptions) => {
  const at = (agoMs: number, sequence: number) =>
    snowflakeAt(nowMs - agoMs, MOMENT_SEQUENCE + 100 + sequence);
  const question = wireMessage({
    id: at(DAY_MS + HOUR_MS, 0),
    channelId: engineering,
    author: ada,
    content: "Should we ship on Friday?",
  });
  const attachmentId = at(4 * DAY_MS, 1);
  const attachmentUrl = `${cdnBaseUrl}/attachments/${engineering}/${attachmentId}/release-notes.png`;

  return [
    question,
    wireMessage({
      id: at(DAY_MS, 2),
      channelId: engineering,
      author: grace,
      type: 19,
      content: "Friday works, after the smoke tests",
      message_reference: { type: 0, message_id: question.id, channel_id: engineering },
      referenced_message: question,
    }),
    wireMessage({
      id: at(3 * DAY_MS, 3),
      channelId: engineering,
      author: linus,
      content: `Ship it <:shipit:${FAKE_DISCORD_EMOJI.shipit}>`,
      reactions: [
        wireReaction({ id: FAKE_DISCORD_EMOJI.shipit, name: "shipit", animated: false }, 2),
        wireReaction({ id: null, name: "👍", animated: false }, 3),
      ],
    }),
    wireMessage({
      id: at(4 * DAY_MS, 4),
      channelId: engineering,
      author: linus,
      content: "Release notes attached",
      attachments: [
        {
          id: attachmentId,
          filename: "release-notes.png",
          content_type: "image/png",
          size: FAKE_DISCORD_PNG.byteLength,
          url: attachmentUrl,
          proxy_url: attachmentUrl,
          width: 1,
          height: 1,
        },
      ],
    }),
    wireMessage({
      id: at(5 * DAY_MS, 5),
      channelId: engineering,
      author: FAKE_DISCORD_BOTS.weatherly,
      content: "Forecast for launch day: 18°C and sunny",
    }),
    wireMessage({
      id: at(7 * DAY_MS, 6),
      channelId: engineering,
      author: ada,
      content: `Welcome <@${grace.id}> to the team`,
      mentions: [grace],
    }),
  ];
};

export interface FakeDiscordHistory {
  readonly messages: ReadonlyArray<FakeDiscordMessage>;
  readonly threads: ReadonlyArray<FakeDiscordThread>;
}

export const seedFakeDiscordHistory = (options: SeedFakeDiscordHistoryOptions) => {
  const plan = releasePlan(options.nowMs);
  const privateThread = hiring(options.nowMs);
  const posts = forumPosts(options.nowMs);

  return {
    messages: [
      ...channelMessages(options.nowMs),
      ...engineeringMoments(options),
      ...plan.messages,
      ...privateThread.messages,
      ...Array.flatMap(posts, ({ messages }) => messages),
    ],
    threads: [
      ...plan.threads,
      ...privateThread.threads,
      ...Array.map(posts, ({ thread }) => thread),
    ],
  } satisfies FakeDiscordHistory;
};

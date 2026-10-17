// i18n-ignore-file: story fixture data, not product copy
import type { TeamKind } from "@reintersect/effect/schema";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Duration, Option, Order, Record, Schema } from "effect";
import { readStateFixture, teamHeadFixture } from "$lib/story/turnStateFixtures";

export const STORY_NOW = Date.now();
export const STORY_SESSION = {
  memberId: "member-story",
  orgId: "organization-story",
  userId: "user-story",
};

const DAY = Duration.toMillis(Duration.days(1));
const HOUR = Duration.toMillis(Duration.hours(1));

export interface StoryCircle {
  readonly slug: string;
  readonly name: string;
  readonly emoji: string;
  readonly visibility?: "public" | "private";
  readonly joinPolicy?: "open" | "default" | "everyone";
  readonly external?: boolean;
  readonly kind?: TeamKind;
  readonly joined?: boolean;
  readonly pin?: string;
  readonly muted?: boolean;
  readonly activeHoursAgo?: number;
  readonly visitedDaysAgo?: number | null;
  readonly news?: boolean;
  readonly description?: string;
}

const activityId = (circle: StoryCircle) =>
  deterministicUlid(STORY_NOW - (circle.activeHoursAgo ?? 6) * HOUR, circle.slug);

export const storyMembership = (circle: StoryCircle) => {
  const latest = activityId(circle);
  const readThrough = deterministicUlid(STORY_NOW - 30 * DAY, `${circle.slug}-read`);

  return {
    id: `membership-${circle.slug}`,
    teamId: `team-${circle.slug}`,
    memberId: STORY_SESSION.memberId,
    role: "member" as const,
    disabled: false,
    createdAt: STORY_NOW - 120 * DAY,
    updatedAt: STORY_NOW - 120 * DAY,
    notificationMode: "all" as const,
    chatNotificationMode: "conversations" as const,
    notificationsMutedAt: circle.muted ? STORY_NOW - DAY : null,
    notificationsMutedUntil: null,
    ...readStateFixture({
      id: `membership-${circle.slug}`,
      lastSeenActivityId: circle.news ? readThrough : latest,
      chatReadEntryId: circle.news ? readThrough : latest,
    }),
    joinedAt: circle.joined === false ? null : STORY_NOW - 120 * DAY,
    lastVisitedAt:
      circle.visitedDaysAgo === null ? null : STORY_NOW - (circle.visitedDaysAgo ?? 1) * DAY,
    pinPosition: circle.pin ?? null,
    team: {
      id: `team-${circle.slug}`,
      slug: circle.slug,
      name: circle.name,
      emoji: circle.emoji,
      description: circle.description ?? null,
      image: null,
      imageTransformedAt: null,
      visibility: circle.visibility ?? "private",
      joinPolicy: circle.joinPolicy ?? "open",
      external: circle.external ?? false,
      kind: circle.kind ?? "chat",
      orgId: STORY_SESSION.orgId,
      createdAt: STORY_NOW - 120 * DAY,
      ...teamHeadFixture({
        id: `team-${circle.slug}`,
        latestActivityId: latest,
        latestStreamEntryId: latest,
        postCount: 4,
        eventCount: 4,
        createdAt: STORY_NOW - 120 * DAY,
      }),
      messageBoardActivity: undefined,
    },
  };
};

type StoryMembership = ReturnType<typeof storyMembership>;

const ThisCircleArgsSchema = Schema.Struct({ circleSlug: Schema.String });
const MeMemberArgsSchema = Schema.Struct({ teamSlug: Schema.String });

interface StoryCircleMenuOptions {
  readonly memberships: ReadonlyArray<StoryMembership>;
  readonly admin: boolean;
}

export const storyCircleMenu = ({ memberships, admin }: StoryCircleMenuOptions) => {
  const circles = Record.fromIterableWith(memberships, ({ team }) => [
    team.slug,
    { ...team, bookmarks: [], teamMembers: [] },
  ]);
  const members = Record.fromIterableWith(memberships, (membership) => [
    membership.team.slug,
    { ...membership, role: admin && membership.joinedAt !== null ? "owner" : "member" },
  ]);

  return {
    thisCircle: (args: unknown) =>
      Schema.decodeUnknownOption(ThisCircleArgsSchema)(args).pipe(
        Option.flatMap(({ circleSlug }) => Record.get(circles, circleSlug)),
        Option.getOrUndefined,
      ),
    meMember: (args: unknown) =>
      Schema.decodeUnknownOption(MeMemberArgsSchema)(args).pipe(
        Option.flatMap(({ teamSlug }) => Record.get(members, teamSlug)),
        Option.getOrUndefined,
      ),
  };
};

export const STORY_PINNED: ReadonlyArray<StoryCircle> = [
  { slug: "launch", name: "Launch", emoji: "🚀", pin: "a0", news: true },
  { slug: "design", name: "Design", emoji: "🎨", pin: "a1", visibility: "public" },
  { slug: "general", name: "General", emoji: "💬", pin: "a2", visibility: "public" },
];

export const STORY_ACTIVE: ReadonlyArray<StoryCircle> = [
  { slug: "research", name: "Research", emoji: "🧪", visitedDaysAgo: 1, news: true },
  { slug: "infra", name: "Infra", emoji: "🛠", visitedDaysAgo: 2 },
  { slug: "growth", name: "Growth", emoji: "📈", visitedDaysAgo: 3 },
  { slug: "hiring", name: "Hiring", emoji: "🤝", visitedDaysAgo: 4 },
  { slug: "board-prep", name: "Board prep", emoji: "📋", visitedDaysAgo: 5 },
  { slug: "support", name: "Support", emoji: "🛟", visitedDaysAgo: 6, news: true },
  { slug: "pricing", name: "Pricing", emoji: "💸", visitedDaysAgo: 9 },
];

export const STORY_QUIET: ReadonlyArray<StoryCircle> = [
  {
    slug: "offsite-2025",
    name: "Offsite 2025",
    emoji: "🏔",
    visitedDaysAgo: 80,
    activeHoursAgo: 900,
  },
  { slug: "brand-refresh", name: "Brand refresh", emoji: "🖌", visitedDaysAgo: 45, muted: true },
  { slug: "old-roadmap", name: "Old roadmap", emoji: "🗺", visitedDaysAgo: 60 },
];

export const STORY_EXTERNAL: ReadonlyArray<StoryCircle> = [
  { slug: "acme", name: "Acme", emoji: "🤝", external: true, activeHoursAgo: 1 },
  { slug: "rocicorp", name: "Rocicorp", emoji: "🤝", external: true, activeHoursAgo: 3 },
  { slug: "northwind", name: "Northwind", emoji: "🤝", external: true, activeHoursAgo: 8 },
  {
    slug: "globex",
    name: "Globex",
    emoji: "🤝",
    external: true,
    activeHoursAgo: 30,
    news: true,
  },
];

export const STORY_DISCOVER: ReadonlyArray<StoryCircle> = [
  {
    slug: "podcast",
    name: "Podcast",
    emoji: "🎧",
    visibility: "public",
    joined: false,
    activeHoursAgo: 2,
  },
  {
    slug: "climbing",
    name: "Climbing",
    emoji: "🧗",
    visibility: "public",
    joined: false,
    activeHoursAgo: 20,
  },
  {
    slug: "book-club",
    name: "Book club",
    emoji: "📚",
    visibility: "public",
    joined: false,
    activeHoursAgo: 50,
  },
];

export const STORY_ALL_CIRCLES = [
  ...STORY_PINNED,
  ...STORY_ACTIVE,
  ...STORY_QUIET,
  ...STORY_EXTERNAL,
  ...STORY_DISCOVER,
];

const CROWD_TOPICS = [
  ["Launch", "🚀"],
  ["Research", "🧪"],
  ["Hiring", "🤝"],
  ["Pricing", "💸"],
  ["Support", "🛟"],
  ["Design", "🎨"],
  ["Infra", "🛠"],
  ["Growth", "📈"],
  ["Events", "🎟"],
  ["Writing", "✍️"],
] as const;

export const STORY_CROWD_CIRCLE_COUNT = 300;

const crowdCircle = (index: number): StoryCircle => {
  const [topic, emoji] = CROWD_TOPICS[index % CROWD_TOPICS.length];
  const base = {
    slug: `crowd-${index}`,
    name: `${topic} ${Math.floor(index / CROWD_TOPICS.length) + 1}`,
    emoji,
  };
  const band = index % 10;

  if (band < 4) {
    return { ...base, visitedDaysAgo: 1 + (index % 25), news: index % 9 === 0 };
  }
  if (band < 7) {
    return {
      ...base,
      visitedDaysAgo: 40 + (index % 200),
      activeHoursAgo: 24 * (30 + (index % 100)),
    };
  }

  return { ...base, visibility: "public", joined: false, activeHoursAgo: 2 + index };
};

export const STORY_CROWD_CIRCLES: ReadonlyArray<StoryCircle> = [
  ...STORY_ALL_CIRCLES,
  ...Array.makeBy(STORY_CROWD_CIRCLE_COUNT - STORY_ALL_CIRCLES.length, crowdCircle),
];

export const storyWaiting = (slug: string, title: string) => ({
  id: `waiting-${slug}`,
  teamId: `team-${slug}`,
  postId: `post-${slug}`,
  memberId: STORY_SESSION.memberId,
  participant: true,
  waitingOn: true,
  waitingSince: STORY_NOW - 2 * HOUR,
  messageCount: 2,
  lastMessageAt: STORY_NOW - 2 * HOUR,
  createdAt: STORY_NOW - DAY,
  updatedAt: STORY_NOW - 2 * HOUR,
  card: { id: `post-${slug}`, teamId: `team-${slug}`, titleText: title },
});

export const storyMention = (slug: string) => ({
  id: `mention-${slug}`,
  memberId: STORY_SESSION.memberId,
  createdAt: STORY_NOW - 3 * HOUR,
  deleteKeys: [`team::team-${slug}`],
  notificationType: "person-mentioned-in-comment",
  isRead: false,
  isArchived: false,
});

export const storyParticipant = (slug: string, memberId: string, firstName: string) => ({
  id: `participant-${slug}-${memberId}`,
  teamId: `team-${slug}`,
  memberId,
  lastMessageAt: STORY_NOW - DAY,
  member: { id: memberId, user: { firstName } },
});

export const STORY_PARTICIPANTS = [
  storyParticipant("podcast", "member-fabia", "Fabia"),
  storyParticipant("podcast", "member-kai", "Kai"),
  storyParticipant("podcast", "member-ada", "Ada"),
  storyParticipant("climbing", "member-kai", "Kai"),
];

const isOpenCircle = (circle: StoryCircle) =>
  circle.joined === false && circle.visibility === "public" && circle.external !== true;

export const storyDiscoverRow = (circle: StoryCircle) => {
  const { team, ...membership } = storyMembership(circle);
  const { head, ...circleTeam } = team;

  return {
    ...head,
    team: {
      ...circleTeam,
      teamMembers: membership,
      conversationMembers: Array.filter(STORY_PARTICIPANTS, ({ teamId }) => teamId === team.id),
    },
  };
};

type StoryDiscoverRow = ReturnType<typeof storyDiscoverRow>;

const LATEST_ACTIVITY_FIRST = Order.reverse(
  Order.combineAll<StoryDiscoverRow>([
    Order.mapInput(
      Order.string,
      ({ latestActivityId }: StoryDiscoverRow) => latestActivityId ?? "",
    ),
    Order.mapInput(Order.number, ({ createdAt }: StoryDiscoverRow) => createdAt),
    Order.mapInput(Order.string, ({ id }: StoryDiscoverRow) => id),
  ]),
);

export const STORY_DISCOVER_CROWD_COUNT = 400;

const discoverCrowdCircle = (index: number): StoryCircle => {
  const [topic, emoji] = CROWD_TOPICS[index % CROWD_TOPICS.length];

  return {
    slug: `open-${index}`,
    name: `${topic} open ${String(index + 1).padStart(3, "0")}`,
    emoji,
    visibility: "public",
    joined: false,
    activeHoursAgo: 1 + index,
  };
};

export const STORY_DISCOVER_CROWD: ReadonlyArray<StoryCircle> = [
  ...STORY_ALL_CIRCLES,
  ...Array.makeBy(STORY_DISCOVER_CROWD_COUNT - STORY_DISCOVER.length, discoverCrowdCircle),
];

const discoverRowsOf = (circles: ReadonlyArray<StoryCircle>) =>
  Array.sort(
    Array.map(Array.filter(circles, isOpenCircle), storyDiscoverRow),
    LATEST_ACTIVITY_FIRST,
  );

export const STORY_DISCOVER_CROWD_LAST_ID = Option.getOrElse(
  Option.map(Array.last(discoverRowsOf(STORY_DISCOVER_CROWD)), ({ id }) => id),
  () => "",
);

const DiscoverArgsSchema = Schema.Struct({
  search: Schema.optional(Schema.String),
  excludeTeamIds: Schema.optional(Schema.Array(Schema.String)),
  limit: Schema.optional(Schema.Number),
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  start: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String }))),
  teamId: Schema.optional(Schema.String),
});

type DiscoverArgs = typeof DiscoverArgsSchema.Type;

const remembered = <V>(cache: Map<string, V>, key: string, build: () => V) =>
  Option.getOrElse(Option.fromNullable(cache.get(key)), () => {
    const value = build();

    cache.set(key, value);
    return value;
  });

export const storyDiscoverList = (circles: ReadonlyArray<StoryCircle>) => {
  const ordered = discoverRowsOf(circles);
  const pages = new Map<string, ReadonlyArray<StoryDiscoverRow>>();
  const singles = new Map<string, StoryDiscoverRow | undefined>();

  const matching = ({ search, excludeTeamIds = [] }: DiscoverArgs) => {
    const terms = Array.filter(
      (search ?? "").toLowerCase().split(/\s+/),
      (term) => term.length > 0,
    );

    return Array.filter(
      ordered,
      ({ id, team }) =>
        !Array.contains(excludeTeamIds, id) &&
        Array.every(terms, (term) => team.name.toLowerCase().includes(term)),
    );
  };

  const page = (args: unknown) =>
    remembered(pages, JSON.stringify(args), () => {
      const filters = Schema.decodeUnknownSync(DiscoverArgsSchema)(args);
      const visible = matching(filters);
      const limit = filters.limit ?? visible.length;
      const startIndex = Option.match(Option.fromNullable(filters.start), {
        onNone: () => -1,
        onSome: ({ id }) => visible.findIndex((row) => row.id === id),
      });

      if (filters.dir === "forward") {
        return Array.take(
          Array.reverse(startIndex === -1 ? visible : visible.slice(0, startIndex)),
          limit,
        );
      }

      return visible.slice(startIndex + 1, startIndex + 1 + limit);
    });

  const single = (args: unknown) =>
    remembered(singles, JSON.stringify(args), () => {
      const filters = Schema.decodeUnknownSync(DiscoverArgsSchema)(args);

      return Option.getOrUndefined(
        Array.findFirst(matching(filters), ({ id }) => id === filters.teamId),
      );
    });

  return { page, single };
};

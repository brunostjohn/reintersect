// i18n-ignore-file: storybook fixtures standing in for workspace members, circle members and invites
import type { MemberPresenceSource } from "@reintersect/zero/helpers";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { Array, Option, Order, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { matchesRoleFilter } from "$lib/components/ui/settings/parts/members/roles";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
import { presenceFixture } from "$lib/story/turnStateFixtures";

export type StoryRows<Row> = "loading" | "error" | ReadonlyArray<Row>;

export const STORY_NOW = Date.now();

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

export interface StoryPerson {
  readonly firstName: string;
  readonly lastName: string;
  readonly name: string;
  readonly email: string;
  readonly image: string | null;
  readonly imageTransformedAt: number | null;
}

export interface StoryStatusColumns {
  readonly customStatusEmoji: string | null;
  readonly customStatusText: string | null;
  readonly customStatusUntil: number | null;
  readonly inCallSince: number | null;
}

export interface StoryWorkspaceMember extends MemberPresenceSource {
  readonly id: string;
  readonly organizationId: string;
  readonly role: "owner" | "admin" | "member";
  readonly subtitle: string | null;
  readonly createdAt: number;
  readonly deactivated: boolean;
  readonly user: StoryPerson;
}

export interface StoryCircleMember {
  readonly id: string;
  readonly memberId: string;
  readonly teamId: string;
  readonly role: "owner" | "admin" | "member";
  readonly joinedAt: number;
  readonly disabled: boolean;
  readonly member: StoryWorkspaceMember;
}

export interface StoryInvite {
  readonly id: string;
  readonly organizationId: string;
  readonly email: string;
  readonly role: string | null;
  readonly status: string;
  readonly expiresAt: number;
  readonly createdAt: number;
  readonly user: Pick<StoryPerson, "firstName" | "lastName" | "name">;
}

interface StoryMemberOptions {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role?: StoryWorkspaceMember["role"];
  readonly subtitle?: string | null;
  readonly email?: string;
  readonly joinedDaysAgo: number;
  readonly status?: Partial<StoryStatusColumns>;
}

export const storyMember = ({
  id,
  firstName,
  lastName,
  role = "member",
  subtitle = null,
  email,
  joinedDaysAgo,
  status,
}: StoryMemberOptions): StoryWorkspaceMember => ({
  id,
  organizationId: STORY_ZERO_SESSION.orgId,
  role,
  subtitle,
  createdAt: STORY_NOW - joinedDaysAgo * DAY,
  deactivated: false,
  ...presenceFixture({ id, ...status }),
  user: {
    firstName,
    lastName,
    name: `${firstName} ${lastName}`,
    email: email ?? `${firstName.toLowerCase()}@northwind.studio`,
    image: null,
    imageTransformedAt: null,
  },
});

export const STORY_ME = storyMember({
  id: STORY_ZERO_SESSION.memberId,
  firstName: "Ana",
  lastName: "Kim",
  role: "admin",
  subtitle: "Head of product",
  joinedDaysAgo: 420,
});

export const STORY_OWNER = storyMember({
  id: "member-theo",
  firstName: "Theo",
  lastName: "Laurent",
  role: "owner",
  subtitle: "Founder",
  joinedDaysAgo: 600,
});

export const STORY_MEMBERS: ReadonlyArray<StoryWorkspaceMember> = [
  storyMember({
    id: "member-priya",
    firstName: "Priya",
    lastName: "Shah",
    subtitle: "Design engineer",
    joinedDaysAgo: 2,
    status: { customStatusEmoji: "🌴", customStatusText: "Back on Monday" },
  }),
  storyMember({
    id: "member-marcus",
    firstName: "Marcus",
    lastName: "Chen",
    role: "admin",
    subtitle: "Engineering lead",
    joinedDaysAgo: 9,
    status: { inCallSince: STORY_NOW - 12 * 60 * 1000 },
  }),
  storyMember({
    id: "member-sofia",
    firstName: "Sofia",
    lastName: "Moreno",
    joinedDaysAgo: 31,
  }),
  storyMember({
    id: "member-long",
    firstName: "Maximiliana Alexandrina",
    lastName: "Featherstonehaugh-Worthington",
    subtitle: "Customer success and partnerships across the whole of Europe",
    email: "maximiliana.featherstonehaugh-worthington@customer-success.northwind.studio",
    joinedDaysAgo: 64,
  }),
  storyMember({
    id: "member-jonas",
    firstName: "Jonas",
    lastName: "Berg",
    subtitle: "Growth",
    joinedDaysAgo: 120,
  }),
  STORY_ME,
  STORY_OWNER,
];

const MANY_FIRST_NAMES = [
  "Amara",
  "Bilal",
  "Chloe",
  "Dmitri",
  "Elena",
  "Farah",
  "Gustavo",
  "Hana",
  "Isaac",
  "Jade",
];
const MANY_LAST_NAMES = ["Okafor", "Novak", "Dubois", "Tanaka", "Silva", "Kowalski"];
const MANY_TITLES = ["Account executive", "Support", "Backend engineer", null, "Recruiting"];

export const STORY_MANY_MEMBERS: ReadonlyArray<StoryWorkspaceMember> = [
  ...STORY_MEMBERS,
  ...Array.makeBy(60, (index) =>
    storyMember({
      id: `member-many-${index}`,
      firstName: MANY_FIRST_NAMES[index % MANY_FIRST_NAMES.length],
      lastName: MANY_LAST_NAMES[index % MANY_LAST_NAMES.length],
      email: `teammate.${index + 1}@northwind.studio`,
      role: index % 9 === 0 ? "admin" : "member",
      subtitle: MANY_TITLES[index % MANY_TITLES.length],
      joinedDaysAgo: 130 + index * 3,
    }),
  ),
];

export const STORY_ADMINS_ONLY: ReadonlyArray<StoryWorkspaceMember> = [STORY_ME, STORY_OWNER];

export const STORY_INVITES: ReadonlyArray<StoryInvite> = [
  {
    id: "invite-lena",
    organizationId: STORY_ZERO_SESSION.orgId,
    email: "lena.fischer@northwind.studio",
    role: "member",
    status: "pending",
    expiresAt: STORY_NOW + 5 * DAY,
    createdAt: STORY_NOW - 2 * DAY,
    user: { firstName: "Ana", lastName: "Kim", name: "Ana Kim" },
  },
  {
    id: "invite-omar",
    organizationId: STORY_ZERO_SESSION.orgId,
    email: "omar@partner-agency.co",
    role: "admin",
    status: "pending",
    expiresAt: STORY_NOW + 6 * HOUR,
    createdAt: STORY_NOW - 6 * DAY,
    user: { firstName: "Theo", lastName: "Laurent", name: "Theo Laurent" },
  },
  {
    id: "invite-long",
    organizationId: STORY_ZERO_SESSION.orgId,
    email: "a.very.long.address.for.the.finance.team@accounts-payable.northwind.studio",
    role: "member",
    status: "pending",
    expiresAt: STORY_NOW + 13 * DAY,
    createdAt: STORY_NOW - 1 * HOUR,
    user: { firstName: "Ana", lastName: "Kim", name: "Ana Kim" },
  },
];

export const STORY_CIRCLE_ID = "team-design";

export const storyCircleMember = (
  member: StoryWorkspaceMember,
  role: StoryCircleMember["role"],
  joinedDaysAgo: number,
): StoryCircleMember => ({
  id: `team-member-${member.id}`,
  memberId: member.id,
  teamId: STORY_CIRCLE_ID,
  role,
  joinedAt: STORY_NOW - joinedDaysAgo * DAY,
  disabled: false,
  member,
});

export const STORY_CIRCLE_MEMBERS: ReadonlyArray<StoryCircleMember> = [
  storyCircleMember(STORY_OWNER, "owner", 300),
  storyCircleMember(STORY_ME, "admin", 280),
  ...Array.map(STORY_MEMBERS.slice(0, 5), (member, index) =>
    storyCircleMember(member, index === 1 ? "admin" : "member", 1 + index * 11),
  ),
];

const ListArgs = Schema.Struct({
  limit: Schema.optional(Schema.Number),
  dir: Schema.optional(Schema.Literal("forward", "backward")),
  start: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String }))),
  id: Schema.optional(Schema.String),
  memberId: Schema.optional(Schema.String),
  search: Schema.optional(Schema.String),
  role: Schema.optional(Schema.Literal("admins", "members")),
  excludeSelf: Schema.optional(Schema.Boolean),
});

type ListFilters = typeof ListArgs.Type;

interface StoryListOptions<Row> {
  readonly rows: StoryRows<Row>;
  readonly orderOf: (row: Row) => number;
  readonly keyOf: (row: Row) => string;
  readonly matches: (row: Row, filters: ListFilters) => boolean;
}

const termsOf = (search: string | undefined) =>
  (search ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term.length > 0);

export const personMatches = (
  person: Pick<StoryPerson, "firstName" | "lastName" | "email">,
  search: string | undefined,
) =>
  termsOf(search).every((term) =>
    [person.firstName, person.lastName, person.email].some((field) =>
      field.toLowerCase().includes(term),
    ),
  );

const filteredStoryList = <Row extends { readonly id: string }>({
  rows,
  orderOf,
  keyOf,
  matches,
}: StoryListOptions<Row>) => {
  const views = new Map<string, StoryZeroView>();
  const ordered =
    rows === "loading" || rows === "error"
      ? []
      : Array.sort(rows, Order.mapInput(Order.reverse(Order.number), orderOf));

  const remember = (key: string, build: () => StoryZeroView) => {
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = build();
    views.set(key, view);

    return view;
  };

  const settled = (build: () => unknown) => {
    if (rows === "loading") return { current: undefined, details: UNKNOWN };
    if (rows === "error") return { current: undefined, details: ERRORED };

    return { current: build(), details: COMPLETE };
  };

  const page = (args: unknown) =>
    remember(`page:${JSON.stringify(args)}`, () => {
      const filters = Schema.decodeUnknownSync(ListArgs)(args);
      const visible = Array.filter(ordered, (row) => matches(row, filters));
      const startIndex = Option.match(Option.fromNullable(filters.start), {
        onNone: () => -1,
        onSome: ({ id }) => visible.findIndex((row) => row.id === id),
      });
      const limit = filters.limit ?? visible.length;
      const backward = visible.slice(startIndex + 1, startIndex + 1 + limit);
      const forward = Array.reverse(
        startIndex === -1 ? visible : visible.slice(0, startIndex),
      ).slice(0, limit);

      return settled(() => (filters.dir === "forward" ? forward : backward));
    });

  const single = (args: unknown) =>
    remember(`single:${JSON.stringify(args)}`, () => {
      const filters = Schema.decodeUnknownSync(ListArgs)(args);
      const key = filters.memberId ?? filters.id;

      return settled(() => ordered.find((row) => keyOf(row) === key && matches(row, filters)));
    });

  return { page, single };
};

const notSelf = (memberId: string, filters: ListFilters) =>
  filters.excludeSelf !== true || memberId !== STORY_ZERO_SESSION.memberId;

export const workspaceMemberList = (rows: StoryRows<StoryWorkspaceMember>) =>
  filteredStoryList({
    rows,
    orderOf: (row) => row.createdAt,
    keyOf: (row) => row.id,
    matches: (row, filters) =>
      notSelf(row.id, filters) &&
      matchesRoleFilter(row.role, filters.role) &&
      personMatches(row.user, filters.search),
  });

export const circleMemberList = (rows: StoryRows<StoryCircleMember>) =>
  filteredStoryList({
    rows,
    orderOf: (row) => row.joinedAt,
    keyOf: (row) => row.memberId,
    matches: (row, filters) =>
      notSelf(row.memberId, filters) &&
      matchesRoleFilter(row.role, filters.role) &&
      personMatches(row.member.user, filters.search),
  });

export const inviteList = (rows: StoryRows<StoryInvite>) =>
  filteredStoryList({
    rows,
    orderOf: (row) => row.createdAt,
    keyOf: (row) => row.id,
    matches: (row, filters) =>
      termsOf(filters.search).every((term) => row.email.toLowerCase().includes(term)),
  });

export const settledView = <Row>(rows: StoryRows<Row>, current: unknown): StoryZeroView => {
  if (rows === "loading") return { current: undefined, details: UNKNOWN };
  if (rows === "error") return { current: undefined, details: ERRORED };

  return { current, details: COMPLETE };
};

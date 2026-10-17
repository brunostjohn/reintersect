// i18n-ignore-file: story fixture data, not product copy
import { Array, Duration, Order, Schema } from "effect";
import { COMPLETE, ERRORED, type StoryZeroView, UNKNOWN } from "$lib/components/agents/storyZero";
import { presenceFixture } from "$lib/story/turnStateFixtures";

export const STORY_NOW = Date.now();
export const STORY_SESSION = {
  memberId: "member-story",
  orgId: "organization-story",
  userId: "user-story",
};

const DAY = Duration.toMillis(Duration.days(1));
const HOUR = Duration.toMillis(Duration.hours(1));

export interface StoryPerson {
  readonly key: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly title?: string;
  readonly timeZone?: string;
  readonly joinedDaysAgo?: number;
  readonly theirs?: { readonly text: string; readonly hoursAgo: number };
  readonly mine?: { readonly text: string; readonly hoursAgo: number };
  readonly unread?: number;
  readonly muted?: boolean;
  readonly pin?: string;
  readonly status?: { readonly emoji: string; readonly text: string };
}

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const storyMessage = (id: string, text: string, hoursAgo: number) => ({
  id,
  content: doc(text),
  kind: "message" as const,
  createdAt: STORY_NOW - hoursAgo * HOUR,
  updatedAt: STORY_NOW - hoursAgo * HOUR,
  editedAt: null,
});

export const storyPersonId = (key: string) => `member-${key}`;

export const storyPerson = (person: StoryPerson) => {
  const id = storyPersonId(person.key);

  return {
    id,
    organizationId: STORY_SESSION.orgId,
    userId: `user-${person.key}`,
    role: "member",
    subtitle: person.title ?? null,
    teamId: null,
    slug: null,
    timeZone: person.timeZone ?? null,
    deactivated: false,
    ...presenceFixture({
      id,
      customStatusEmoji: person.status?.emoji ?? null,
      customStatusText: person.status?.text ?? null,
      customStatusUntil: person.status === undefined ? null : STORY_NOW + DAY,
    }),
    sortName: `${person.firstName} ${person.lastName}`.toLowerCase(),
    createdAt: STORY_NOW - (person.joinedDaysAgo ?? 120) * DAY,
    updatedAt: STORY_NOW - DAY,
    user: {
      id: `user-${person.key}`,
      name: `${person.firstName} ${person.lastName}`,
      firstName: person.firstName,
      lastName: person.lastName,
      email: `${person.key}@example.com`,
      image: null,
      imageTransformedAt: null,
    },
    fromConversations: [
      {
        id: `conversation-${person.key}`,
        fromMemberId: id,
        toMemberId: STORY_SESSION.memberId,
        lastReadMessageId: null,
        unreadCount: person.unread ?? 0,
        messageCount: 4,
        eventCount: 4,
        markedUnreadAt: null,
        notificationsMutedAt: person.muted ? STORY_NOW - DAY : null,
        notificationsMutedUntil: null,
        createdAt: STORY_NOW - 30 * DAY,
        updatedAt: STORY_NOW - DAY,
      },
    ],
    fromChatMessages:
      person.theirs === undefined
        ? undefined
        : storyMessage(`from-${person.key}`, person.theirs.text, person.theirs.hoursAgo),
    toChatMessages:
      person.mine === undefined
        ? undefined
        : storyMessage(`to-${person.key}`, person.mine.text, person.mine.hoursAgo),
    pinnedBy:
      person.pin === undefined
        ? undefined
        : {
            id: `pin-${person.key}`,
            memberId: STORY_SESSION.memberId,
            pinnedMemberId: id,
            position: person.pin,
            createdAt: STORY_NOW - DAY,
            updatedAt: STORY_NOW - DAY,
          },
  };
};

export const STORY_PINNED_PEOPLE: ReadonlyArray<StoryPerson> = [
  {
    key: "fabia",
    firstName: "Fabia",
    lastName: "Becaus",
    title: "CEO / Co-founder",
    pin: "a0",
    theirs: { text: "Can you look at the pricing page before lunch?", hoursAgo: 1 },
    unread: 2,
  },
  {
    key: "austin",
    firstName: "Austin",
    lastName: "Powers",
    title: "Engineering",
    pin: "a1",
    mine: { text: "Pushed the fix, it's on staging", hoursAgo: 30 },
    timeZone: "America/New_York",
  },
];

export const STORY_ACTIVE_PEOPLE: ReadonlyArray<StoryPerson> = [
  {
    key: "ada",
    firstName: "Ada",
    lastName: "Okafor",
    title: "Design lead",
    theirs: { text: "Is the onboarding copy final?", hoursAgo: 3 },
    status: { emoji: "🎧", text: "Heads down" },
  },
  {
    key: "kai",
    firstName: "Kai",
    lastName: "Lindqvist",
    title: "Product",
    mine: { text: "I'll send the deck tomorrow", hoursAgo: 20 },
    timeZone: "Europe/Stockholm",
  },
  {
    key: "lou",
    firstName: "Lou",
    lastName: "Martin",
    title: "Sales",
    theirs: { text: "Thanks, that helps a lot", hoursAgo: 72 },
  },
  {
    key: "mira",
    firstName: "Mira",
    lastName: "Shah",
    title: "Support",
    theirs: { text: "Customer is asking about SSO again", hoursAgo: 100 },
    muted: true,
  },
];

export const STORY_QUIET_PEOPLE: ReadonlyArray<StoryPerson> = [
  {
    key: "noor",
    firstName: "Noor",
    lastName: "Haddad",
    title: "Finance",
    mine: { text: "Invoice sent", hoursAgo: 24 * 45 },
  },
  {
    key: "theo",
    firstName: "Theo",
    lastName: "Brandt",
    title: "Recruiting",
    theirs: { text: "Offer accepted!", hoursAgo: 24 * 70 },
  },
];

export const STORY_NEW_PEOPLE: ReadonlyArray<StoryPerson> = [
  { key: "iris", firstName: "Iris", lastName: "Chen", title: "Engineering", joinedDaysAgo: 2 },
  { key: "omar", firstName: "Omar", lastName: "Diallo", title: "Marketing", joinedDaysAgo: 9 },
  { key: "sven", firstName: "Sven", lastName: "Aalto", joinedDaysAgo: 60 },
];

export const STORY_SMALL_TEAM: ReadonlyArray<StoryPerson> = [
  {
    key: "fabia",
    firstName: "Fabia",
    lastName: "Becaus",
    title: "CEO / Co-founder",
    joinedDaysAgo: 30,
  },
  {
    key: "austin",
    firstName: "Austin",
    lastName: "Powers",
    title: "Engineering",
    joinedDaysAgo: 20,
  },
  { key: "ada", firstName: "Ada", lastName: "Okafor", title: "Design lead", joinedDaysAgo: 4 },
];

export const STORY_WORKSPACE: ReadonlyArray<StoryPerson> = [
  ...STORY_PINNED_PEOPLE,
  ...STORY_ACTIVE_PEOPLE,
  ...STORY_QUIET_PEOPLE,
  ...STORY_NEW_PEOPLE,
];

export const STORY_BUSY_WORKSPACE: ReadonlyArray<StoryPerson> = Array.map(
  STORY_WORKSPACE,
  (person, index): StoryPerson =>
    person.pin === undefined && index < 9
      ? {
          ...person,
          muted: false,
          unread: index + 1,
          theirs: { text: "Got a minute?", hoursAgo: index + 1 },
        }
      : person,
);

export const STORY_THIN_WORKSPACE: ReadonlyArray<StoryPerson> = [
  ...Array.take(STORY_ACTIVE_PEOPLE, 1),
  ...STORY_QUIET_PEOPLE,
  ...STORY_NEW_PEOPLE,
  ...Array.map(STORY_SMALL_TEAM, (person) => ({ ...person, key: `${person.key}2` })),
];

export const storyPairStates = [
  {
    id: "pair-ada",
    organizationId: STORY_SESSION.orgId,
    memberAId: storyPersonId("ada"),
    memberBId: STORY_SESSION.memberId,
    waitingOnMemberIds: [STORY_SESSION.memberId],
    waitingSince: STORY_NOW - 3 * HOUR,
    updatedAt: STORY_NOW - 3 * HOUR,
  },
];

export const storyPromises = [
  {
    id: "promise-kai",
    organizationId: STORY_SESSION.orgId,
    ownerMemberId: STORY_SESSION.memberId,
    text: "send the deck",
    dueAt: STORY_NOW + 4 * HOUR,
    createdAt: STORY_NOW - 20 * HOUR,
    status: "open",
    counterparts: [{ id: "counterpart-kai", memberId: storyPersonId("kai") }],
  },
];

export const storyCoActivity = Array.map(["iris", "omar"], (key, index) => ({
  id: `co-${key}`,
  memberId: storyPersonId(key),
  teamId: "team-general",
  lastMessageAt: STORY_NOW - (index + 1) * DAY,
}));

const CROWD_FIRST_NAMES = [
  "Amara",
  "Bastian",
  "Chiara",
  "Dmitri",
  "Elif",
  "Farah",
  "Gustav",
  "Hana",
  "Ibrahim",
  "Joon",
  "Keira",
  "Luca",
  "Maren",
  "Nikhil",
  "Olu",
  "Paloma",
  "Quentin",
  "Rhea",
  "Soren",
  "Tamsin",
] as const;

const CROWD_LAST_NAMES = [
  "Abara",
  "Bergstrom",
  "Castillo",
  "Dubois",
  "Eriksen",
  "Fontaine",
  "Gallo",
  "Hoang",
  "Iyer",
  "Jansen",
  "Kowalski",
  "Lindgren",
  "Mbeki",
  "Novak",
  "Osei",
  "Petrov",
  "Quist",
  "Rossi",
  "Sato",
  "Tanaka",
  "Ueda",
  "Varga",
  "Weber",
  "Yilmaz",
  "Zhou",
] as const;

const CROWD_TITLES = ["Engineering", "Design", "Sales", "Support", "Finance", "Product"] as const;

const CROWD_LINES = [
  "Can you review the draft before Friday?",
  "Shipped it, thanks for the help",
  "Are we still on for the planning call?",
  "Sent over the numbers from last quarter",
] as const;

export const STORY_CROWD_SIZE = 500;

const crowdPerson = (index: number): StoryPerson => {
  const firstName = CROWD_FIRST_NAMES[index % CROWD_FIRST_NAMES.length];
  const lastName =
    CROWD_LAST_NAMES[Math.floor(index / CROWD_FIRST_NAMES.length) % CROWD_LAST_NAMES.length];
  const line = CROWD_LINES[index % CROWD_LINES.length];
  const base: StoryPerson = {
    key: `crowd-${index}`,
    firstName,
    lastName,
    title: CROWD_TITLES[index % CROWD_TITLES.length],
    joinedDaysAgo: 40 + (index % 300),
  };

  if (index % 7 === 0) return { ...base, theirs: { text: line, hoursAgo: 2 + index }, unread: 1 };
  if (index % 5 === 0) return { ...base, mine: { text: line, hoursAgo: 24 * (40 + (index % 60)) } };
  if (index % 3 === 0) return { ...base, theirs: { text: line, hoursAgo: 6 + index * 2 } };

  return base;
};

export const STORY_CROWD_WORKSPACE: ReadonlyArray<StoryPerson> = [
  ...STORY_WORKSPACE,
  ...Array.makeBy(STORY_CROWD_SIZE - STORY_WORKSPACE.length, crowdPerson),
];

export type StoryPeopleState =
  | "populated"
  | "busy"
  | "thin"
  | "crowd"
  | "small"
  | "alone"
  | "loading"
  | "error"
  | "everyoneLoading"
  | "everyoneError";

const PEOPLE_BY_STATE: Record<StoryPeopleState, ReadonlyArray<StoryPerson>> = {
  populated: STORY_WORKSPACE,
  busy: STORY_BUSY_WORKSPACE,
  thin: STORY_THIN_WORKSPACE,
  crowd: STORY_CROWD_WORKSPACE,
  small: STORY_SMALL_TEAM,
  alone: [],
  loading: [],
  error: [],
  everyoneLoading: STORY_WORKSPACE,
  everyoneError: STORY_WORKSPACE,
};

interface StoryPeopleViewOptions {
  readonly state: StoryPeopleState;
  readonly admin: boolean;
}

type StoryMemberRow = ReturnType<typeof storyPerson>;

interface StoryCursorRow {
  readonly id: string;
  readonly sortName: string;
}

const EveryonePageArgs = Schema.Struct({
  search: Schema.optional(Schema.String),
  limit: Schema.Number,
  dir: Schema.Literal("forward", "backward"),
  start: Schema.NullOr(Schema.Struct({ id: Schema.String, sortName: Schema.String })),
});

const EveryoneRowArgs = Schema.Struct({
  search: Schema.optional(Schema.String),
  id: Schema.String,
});

const A_TO_Z = Order.combine(
  Order.mapInput(Order.string, ({ sortName }: StoryCursorRow) => sortName),
  Order.mapInput(Order.string, ({ id }: StoryCursorRow) => id),
);

const everyoneMatches = (row: StoryMemberRow, search: string | undefined) =>
  Array.every(
    Array.filter((search ?? "").trim().toLowerCase().split(/\s+/), (term) => term.length > 0),
    (term) => row.sortName.includes(term) || (row.subtitle ?? "").toLowerCase().includes(term),
  );

const everyonePager = (people: ReadonlyArray<StoryPerson>) => {
  const ordered = Array.sort(Array.map(people, storyPerson), A_TO_Z);
  const views = new Map<string, StoryZeroView>();

  const remember = (key: string, build: () => unknown) => {
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = { current: build(), details: COMPLETE };
    views.set(key, view);

    return view;
  };

  const page = (args: unknown) =>
    remember(`page:${JSON.stringify(args)}`, () => {
      const { search, limit, dir, start } = Schema.decodeUnknownSync(EveryonePageArgs)(args);
      const visible = Array.filter(ordered, (row) => everyoneMatches(row, search));

      if (dir === "forward") {
        return Array.take(
          start === null ? visible : Array.filter(visible, (row) => A_TO_Z(row, start) > 0),
          limit,
        );
      }

      return Array.take(
        Array.reverse(
          start === null ? visible : Array.filter(visible, (row) => A_TO_Z(row, start) < 0),
        ),
        limit,
      );
    });

  const single = (args: unknown) =>
    remember(`single:${JSON.stringify(args)}`, () => {
      const { search, id } = Schema.decodeUnknownSync(EveryoneRowArgs)(args);

      return ordered.find((row) => row.id === id && everyoneMatches(row, search));
    });

  return { page, single };
};

const peopleViewFor = (state: StoryPeopleState): StoryZeroView => {
  if (state === "loading") return { current: undefined, details: UNKNOWN };
  if (state === "error") return { current: undefined, details: ERRORED };

  return { current: Array.map(PEOPLE_BY_STATE[state], storyPerson), details: COMPLETE };
};

const everyoneViewFor = (state: StoryPeopleState) => {
  const pager = everyonePager(PEOPLE_BY_STATE[state]);

  return (queryName: string | undefined, args: unknown): StoryZeroView | undefined => {
    if (queryName !== "people.everyonePage" && queryName !== "people.everyoneRow") {
      return undefined;
    }
    if (state === "loading" || state === "everyoneLoading") {
      return { current: undefined, details: UNKNOWN };
    }
    if (state === "error" || state === "everyoneError") {
      return { current: undefined, details: ERRORED };
    }

    return queryName === "people.everyonePage" ? pager.page(args) : pager.single(args);
  };
};

export const storyPeopleView = ({ state, admin }: StoryPeopleViewOptions) => {
  const quiet = state === "small" || state === "alone";
  const everyone = everyoneViewFor(state);
  const views: Record<string, StoryZeroView> = {
    "people.myPeople": peopleViewFor(state),
    "dmExtras.myPairStates": { current: quiet ? [] : storyPairStates, details: COMPLETE },
    "dmExtras.myPromises": { current: quiet ? [] : storyPromises, details: COMPLETE },
    "people.circleCoActivity": { current: storyCoActivity, details: COMPLETE },
    "people.meMember": {
      current: { id: STORY_SESSION.memberId, role: admin ? "owner" : "member" },
      details: COMPLETE,
    },
    "favourites.mine": { current: [], details: COMPLETE },
  };

  return (queryName: string | undefined, args?: unknown): StoryZeroView =>
    everyone(queryName, args) ??
    views[queryName ?? ""] ?? { current: undefined, details: COMPLETE };
};

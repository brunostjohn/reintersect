// i18n-ignore-file: story fixture content standing in for a launch-week circle
import type { CardMemberSource } from "$lib/components/circleChat/rowSources";
import type { TableSource } from "$lib/components/circleChat/table/tableRows";
import type { ConversationPhase } from "$lib/components/circleChat/types";
import type { BoardSource, BoardStatusSource } from "./boardColumns";
import { Array, Order } from "effect";
import { minutesAgo } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import {
  cardRow,
  conversationOfPost,
  type FixturePerson,
  memberIdOf,
  memberRow,
} from "$lib/story/chatPlayground/chatRowFixtures";

export const STORY_ADA: FixturePerson = { id: "ada", name: "Ada Okafor", kind: "member" };
export const STORY_KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
export const STORY_MIRA: FixturePerson = { id: "mira", name: "Mira Santos", kind: "member" };
export const STORY_THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };
export const STORY_JUN: FixturePerson = { id: "jun", name: "Jun Park", kind: "member" };
export const STORY_SAM: FixturePerson = { id: "sam", name: "Sam Okoye", kind: "member" };

export const STORY_PEOPLE = [STORY_ADA, STORY_KAI, STORY_MIRA, STORY_THEO, STORY_JUN, STORY_SAM];

export const STORY_VIEWER_MEMBER_ID = memberIdOf(STORY_THEO.id);

interface StoryCardOptions {
  readonly id: string;
  readonly title: string;
  readonly titleSource?: "machine" | "person";
  readonly phase: ConversationPhase;
  readonly engaged?: boolean;
  readonly whereStands: string | null;
  readonly lineShown?: boolean;
  readonly people: ReadonlyArray<FixturePerson>;
  readonly waitingOn?: ReadonlyArray<FixturePerson>;
  readonly waitingOnRoom?: boolean;
  readonly minutes: number;
  readonly messages: number;
  readonly decided?: boolean;
  readonly status?: BoardStatusSource;
}

const HOUR = 60;
const DAY = 24 * HOUR;

const members = (
  people: ReadonlyArray<FixturePerson>,
  waitingOn: ReadonlyArray<FixturePerson>,
): ReadonlyArray<CardMemberSource> =>
  Array.map(people, (person) => ({
    memberId: memberIdOf(person.id),
    participant: true,
    waitingOn: waitingOn.includes(person),
    member: memberRow(person),
  }));

export const storyCard = (options: StoryCardOptions): BoardSource => {
  const lastMessageAt = minutesAgo(options.minutes);
  const row = cardRow({
    conversation: options.id,
    title: options.title,
    titleSource: options.titleSource ?? "machine",
    phase: options.phase,
    engaged: options.engaged ?? true,
    phaseSource: "machine",
    phaseChangedAt: lastMessageAt,
    createdAt: minutesAgo(options.minutes + 3 * DAY),
    lastMessageAt,
    whereStands: options.whereStands,
    lineShown: options.lineShown,
    starter: options.people[0] ?? STORY_THEO,
    members: members(options.people, options.waitingOn ?? []),
    statusChanges: [],
    commentCount: options.messages,
    agreed: null,
    decided: options.decided ?? options.phase === "decided",
  });

  return {
    ...row,
    waitingOnRoom: options.waitingOnRoom ?? false,
    circleStatusId: options.status?.id ?? null,
    circleStatus: options.status,
  };
};

const status = (
  id: string,
  phase: ConversationPhase,
  label: string,
  position: number,
): BoardStatusSource => ({ id: `status-${id}`, phase, label, state: "active", position });

export const STORY_STATUSES = {
  needsSpec: status("needs-spec", "discussing", "Needs a spec", 1),
  legal: status("legal", "waiting", "Waiting on legal", 2),
  review: status("review", "doing", "In review", 3),
  shipping: status("shipping", "doing", "Shipping", 4),
  shipped: status("shipped", "done", "Shipped", 5),
};

export const STORY_LONG_STATUS = status(
  "procurement",
  "waiting",
  "Waiting on legal review from Northwind's procurement team before the pilot",
  7,
);

export const STORY_PROPOSED_STATUS: BoardStatusSource = {
  ...status("blocked", "waiting", "Blocked on design", 6),
  state: "proposed",
};

export const NOT_ENGAGED_CARD = storyCard({
  id: "testflight",
  title: "TestFlight build 214 is up",
  phase: "discussing",
  engaged: false,
  whereStands: "Kai shared TestFlight build 214 with the new onboarding.",
  people: [STORY_KAI, STORY_JUN],
  minutes: 4,
  messages: 3,
});

export const LINE_HIDDEN_CARD = storyCard({
  id: "pricing-copy",
  title: "Pricing page copy review",
  phase: "waiting",
  whereStands: "Mira is waiting on Theo to review the pricing page copy.",
  lineShown: false,
  people: [STORY_MIRA, STORY_THEO],
  waitingOn: [STORY_THEO],
  minutes: 6,
  messages: 2,
});

interface BoardStoryOptions {
  readonly statuses: boolean;
}

export const launchWeekCards = ({ statuses }: BoardStoryOptions) => {
  const pick = (value: BoardStatusSource) => (statuses ? value : undefined);

  return [
    storyCard({
      id: "hexclave-sso",
      title: "SSO doc for Hexclave",
      phase: "waiting",
      whereStands: "Hexclave asked twice for the SSO doc; Ada handed it to Theo for Thursday.",
      people: [STORY_ADA, STORY_THEO],
      waitingOn: [STORY_THEO],
      minutes: 8,
      messages: 5,
    }),
    storyCard({
      id: "saml",
      title: "SAML for the Hexclave pilot",
      titleSource: "person",
      phase: "doing",
      whereStands: "Mira's SAML callback PR is in review; Hexclave kickoff is Thursday.",
      people: [STORY_MIRA, STORY_THEO],
      minutes: 22,
      messages: 12,
      status: pick(STORY_STATUSES.review),
    }),
    storyCard({
      id: "status-page",
      title: "Status page vendor",
      phase: "discussing",
      whereStands: "Theo's pricing out instatus against betteruptime's custom domain tier.",
      people: [STORY_THEO, STORY_MIRA],
      minutes: 50,
      messages: 6,
    }),
    storyCard({
      id: "typing",
      title: "Typing indicators acting weird",
      phase: "waiting",
      whereStands:
        "Kai's checking whether the socket reconnect drops typing events; Mira has a repro after sleep.",
      people: [STORY_MIRA, STORY_KAI, STORY_ADA],
      waitingOn: [STORY_KAI],
      minutes: 51,
      messages: 7,
    }),
    storyCard({
      id: "og-image",
      title: "Old OG image on X",
      phase: "waiting",
      whereStands: "Mira asked the room why X still shows last week's link preview image.",
      people: [STORY_MIRA],
      waitingOnRoom: true,
      minutes: 53,
      messages: 2,
    }),
    storyCard({
      id: "pricing",
      title: "Drop the annual toggle on pricing",
      phase: "agreed",
      whereStands:
        "Ada and Theo agreed to drop the annual toggle. Annual stays a sales call option.",
      people: [STORY_ADA, STORY_THEO],
      minutes: 56,
      messages: 4,
    }),
    storyCard({
      id: "launch-tweets",
      title: "Launch tweet thread",
      titleSource: "person",
      phase: "discussing",
      whereStands: "Mira drafted five tweets; Ada wants the demo GIF in the first one.",
      people: [STORY_MIRA, STORY_ADA],
      minutes: 2 * HOUR,
      messages: 11,
    }),
    storyCard({
      id: "northwind",
      title: "Northwind contract",
      phase: "waiting",
      whereStands:
        "Northwind's procurement wants their legal team to read the DPA before signing, which Ada thinks could take weeks, so Theo is drafting a shorter security summary to unblock the pilot in the meantime.",
      people: [STORY_ADA, STORY_THEO, STORY_KAI],
      minutes: 3 * HOUR,
      messages: 23,
      status: pick(STORY_STATUSES.legal),
    }),
    storyCard({
      id: "maker-comment",
      title: "Product Hunt maker comment",
      phase: "discussing",
      whereStands: "Ada's first draft is in; Kai thinks it's twice as long as it should be.",
      people: [STORY_ADA, STORY_KAI],
      minutes: 3 * HOUR + 20,
      messages: 8,
    }),
    storyCard({
      id: "onboarding",
      title: "Onboarding checklist rewrite",
      phase: "doing",
      whereStands: "Kai is rewriting the checklist on a branch; the old retry logic goes first.",
      people: [STORY_KAI],
      minutes: 3 * HOUR + 40,
      messages: 9,
    }),
    storyCard({
      id: "embargo",
      title: "Press embargo time",
      phase: "waiting",
      whereStands: "Jun needs Ada to confirm 9am PT before the press list goes out.",
      people: [STORY_JUN, STORY_ADA],
      waitingOn: [STORY_ADA],
      minutes: 4 * HOUR,
      messages: 4,
    }),
    storyCard({
      id: "demo-video",
      title: "Demo video cut",
      phase: "doing",
      whereStands: "Sam is cutting the 85-second demo; the voiceover lands tomorrow.",
      people: [STORY_SAM, STORY_ADA],
      minutes: 5 * HOUR,
      messages: 14,
      status: pick(STORY_STATUSES.shipping),
    }),
    storyCard({
      id: "welcome-email",
      title: "Welcome email sends twice",
      phase: "done",
      whereStands: "Kai fixed the double webhook retry and deployed it.",
      people: [STORY_KAI, STORY_MIRA],
      minutes: 5 * HOUR + 30,
      messages: 6,
    }),
    storyCard({
      id: "launch-day",
      title: "Launch on Tuesday, not Monday",
      titleSource: "person",
      phase: "agreed",
      whereStands: "Everyone agreed on Tuesday; Monday clashes with the infra review.",
      people: [STORY_KAI, STORY_MIRA, STORY_ADA, STORY_THEO, STORY_JUN],
      minutes: 6 * HOUR,
      messages: 23,
    }),
    storyCard({
      id: "onboarding-email",
      title: "Onboarding email copy",
      phase: "discussing",
      whereStands: null,
      people: [STORY_SAM],
      minutes: DAY,
      messages: 2,
      status: pick(STORY_STATUSES.needsSpec),
    }),
    storyCard({
      id: "changelog",
      title: "Changelog for 2.0",
      phase: "done",
      whereStands: "Published; Jun linked it from the launch post.",
      people: [STORY_JUN],
      minutes: DAY + 2 * HOUR,
      messages: 3,
      status: pick(STORY_STATUSES.shipped),
    }),
    storyCard({
      id: "designer",
      title: "Second designer in Q4",
      phase: "decided",
      whereStands: "One senior product designer in Q4, contractor until the offer is signed.",
      people: [STORY_ADA, STORY_MIRA],
      minutes: DAY + 2 * HOUR + 30,
      messages: 31,
    }),
  ];
};

const BUSY_TITLES = [
  "Status page vendor",
  "SSO doc for Hexclave",
  "Launch tweet thread",
  "Typing indicators acting weird",
  "Northwind contract",
  "Press embargo time",
  "Onboarding email copy",
  "Retry logic in the webhook worker",
  "Q4 hiring plan",
  "Pricing page FAQ",
  "Flaky upload test on CI",
  "Customer advisory board invites",
  "Dark mode contrast on charts",
  "Rate limits for the public API",
  "Billing emails land in spam",
  "Offsite dates in November",
  "Search ranking for old threads",
  "Mobile push permission prompt",
  "Security questionnaire for Acme",
  "Docs site navigation",
] as const;

const BUSY_LINES = [
  "Theo's pricing out two vendors; Mira wants the custom domain tier.",
  "Ada handed it to Kai for Thursday.",
  null,
  "Kai has a repro after sleep; the socket reconnect drops events.",
  "Legal wants another read before anyone signs.",
  "Jun needs a yes on 9am PT before the press list goes out.",
  "Mira drafted three versions; Sam prefers the shortest.",
  null,
  "Everyone's fine with two hires, the open question is when.",
  "Sam is collecting the questions sales hears most.",
] as const;

const BUSY_PHASES = ["discussing", "waiting", "agreed", "decided", "doing", "done"] as const;

export const BUSY_LANE_CARDS = 40;

const busyTitle = (index: number) => BUSY_TITLES[index % BUSY_TITLES.length] ?? BUSY_TITLES[0];

const busyPeople = (index: number) =>
  Array.filterMap(
    Array.makeBy(1 + (index % 3), (offset) => (index + offset) % STORY_PEOPLE.length),
    (at) => Array.get(STORY_PEOPLE, at),
  );

const newestFirst = Order.reverse(
  Order.mapInput(Order.number, ({ lastMessageAt }: BoardSource) => lastMessageAt),
);

export const busyBoardCards = () =>
  Array.sort(
    Array.flatMap(BUSY_PHASES, (phase, lane) =>
      Array.makeBy(BUSY_LANE_CARDS, (index) => {
        const people = busyPeople(index + lane);

        return storyCard({
          id: `busy-${phase}-${index + 1}`,
          title: busyTitle(index + lane * 3),
          titleSource: index % 4 === 0 ? "person" : "machine",
          phase,
          whereStands: BUSY_LINES[(index + lane) % BUSY_LINES.length] ?? null,
          people,
          waitingOn: phase === "waiting" ? people.slice(0, 1) : [],
          minutes: 6 + index * 95 + lane * 11,
          messages: 2 + ((index * 7 + lane) % 24),
        });
      }),
    ),
    newestFirst,
  );

const STORY_DECISIONS: Readonly<Partial<Record<string, string>>> = {
  saml: "Ship SAML before the Hexclave pilot",
  "demo-video": "Keep the launch demo under 90 seconds",
  changelog: "Publish the 2.0 changelog on launch day",
  designer: "Hire a senior product designer in Q4",
};

export const withStoryDecisions = (rows: ReadonlyArray<BoardSource>) =>
  Array.map(rows, (row): BoardSource & TableSource => {
    const conversation = conversationOfPost(row.id);
    const title = STORY_DECISIONS[conversation];

    if (title === undefined || row.post === undefined) return row;

    const id = `decision-${conversation}`;

    return {
      ...row,
      post: { ...row.post, currentDecisionId: id, currentDecision: { id, titleText: title } },
    };
  });

export const withoutDecisionTitles = (rows: ReadonlyArray<BoardSource & TableSource>) =>
  Array.map(rows, (row): BoardSource & TableSource =>
    row.post === undefined ? row : { ...row, post: { ...row.post, currentDecision: null } },
  );

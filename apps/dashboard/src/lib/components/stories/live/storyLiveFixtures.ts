// i18n-ignore-file: storybook fixtures standing in for a story's sources, people, activity and chat
import type { FixturePerson } from "$lib/story/chatPlayground/chatRowFixtures";
import { Array, Duration, Option } from "effect";
import {
  memberIdOf,
  memberRow,
  messageSource,
  reactionRow,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { STORY_ACTIVITY_DAYS, storyActivityFrom } from "./liveActivity";

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));

const DAY_MS = Duration.toMillis(Duration.days(1));

export const LIVE_STORY_ID = "story-mobile";

export const LIVE_NOW = Date.now();

export type LiveScenario = "loading" | "error" | "empty" | "populated" | "many";

export const LIVE_TEAM = { id: "team-mobile", name: "Mobile", slug: "mobile", emoji: "📱" };

const LIVE_TEAMS = [
  LIVE_TEAM,
  { id: "team-design", name: "Design", slug: "design", emoji: "🎨" },
  { id: "team-growth", name: "Growth", slug: "growth", emoji: "🌱" },
];

export const GRACE: FixturePerson = { id: "grace", name: "Grace Hopper", kind: "member" };

export const ADA: FixturePerson = { id: "ada", name: "Ada Okafor", kind: "member" };

export const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };

export const LIVE_VIEWER: FixturePerson = { id: "story", name: "Riley Chen", kind: "member" };

const CONVERSATIONS = [
  { title: "Offline sync for the iOS app", stands: "Waiting on Grace to confirm the cache size." },
  { title: "Push notification copy", stands: "Agreed to ship the shorter wording." },
  { title: "TestFlight build 214 crashes", stands: "Kai is bisecting the crash on iOS 27." },
  { title: "Tab bar gestures", stands: "The swipe threshold is being tuned." },
  { title: "App Store screenshots", stands: "Choosing which three screens to lead with." },
];

const PHASES = ["waiting", "agreed", "doing", "doing", "discussing"] as const;

const DECISIONS = [
  {
    title: "Ship offline mode behind a setting",
    summary: "Offline mode ships in 3.2, off by default, with a setting under Storage.",
  },
  {
    title: "Drop iOS 17 support",
    summary: "The next release needs iOS 18 or later. 4% of sessions are affected.",
  },
  {
    title: "Use the native share sheet",
    summary: "Sharing uses the system sheet on iOS and Android instead of our own.",
  },
];

const SETTLED_FACTS = [
  "The mobile app ships every second Thursday.",
  "Grace owns the offline sync rollout.",
  "Crash reports go to the Mobile alerts circle.",
  "App Store review usually takes two days.",
  "Push notifications stay off for new installs until onboarding finishes.",
];

const RUN_MESSAGES = [
  { person: GRACE, text: "Offline mode is ready for TestFlight. I kept the cache at 200 MB." },
  { person: GRACE, text: "If that's too big for older phones we can drop it to 120." },
  { person: KAI, text: "200 is fine on everything we support now that iOS 17 is gone." },
  { person: ADA, text: "Can we get a setting for it? Some people will want it off." },
  { person: GRACE, text: "Yes, it'll live under Storage and default to off." },
];

const ACTIVITY_SHAPE = [0, 1, 0, 3, 5, 2, 0, 0, 4, 7, 6, 2, 1, 0];

export const LIVE_RUN_MESSAGE_IDS = Array.makeBy(
  RUN_MESSAGES.length,
  (index) => `run-message-${index}`,
);

const at = <T>(items: ReadonlyArray<T>, index: number, fallback: T) =>
  items[index % items.length] ?? fallback;

const indexOf = (id: string) => Number(id.split("-").at(-1) ?? 0);

const teamAt = (index: number) => at(LIVE_TEAMS, index, LIVE_TEAM);

export const liveSources = (kind: "conversation" | "decision", count: number) =>
  Array.makeBy(count, (index) => ({
    id: `source-${kind}-${index}`,
    storyId: LIVE_STORY_ID,
    kind,
    postId: `post-${kind}-${index}`,
    decisionId: kind === "decision" ? `decision-${index}` : null,
    state: "active",
    gateKind: "story",
    gateKey: "story",
    occurredAt: LIVE_NOW - (index + 1) * DAY_MS,
    lastActivityAt: LIVE_NOW - index * 47 * MINUTE_MS,
  }));

export const liveRelatedCard = (postId: string) => {
  const index = indexOf(postId);
  const conversation = at(CONVERSATIONS, index, CONVERSATIONS[0]);

  return {
    id: postId,
    teamId: teamAt(index).id,
    titleText:
      index < CONVERSATIONS.length ? conversation.title : `${conversation.title}, part ${index}`,
    titleSource: index % 3 === 1 ? "person" : "machine",
    phase: at(PHASES, index, "discussing"),
    whereStands: conversation.stands,
    team: teamAt(index),
    circleStatus: null,
  };
};

export const liveCitedDecision = (decisionId: string) => {
  const index = indexOf(decisionId);
  const decision = at(DECISIONS, index, DECISIONS[0]);

  return {
    id: `post-decision-${index}`,
    currentDecisionId: index === 2 ? "decision-newer" : decisionId,
    team: teamAt(index),
    author: undefined,
    comments: undefined,
    decisions: {
      id: decisionId,
      titleText: decision.title,
      summaryText: decision.summary,
      sourceRun: undefined,
    },
  };
};

const MORE_PEOPLE: ReadonlyArray<FixturePerson> = [
  { id: "noor", name: "Noor Haddad", kind: "member" },
  { id: "tomas", name: "Tomás Rivera", kind: "member" },
  { id: "mei", name: "Mei Tanaka", kind: "member" },
  { id: "sam", name: "Sam Okoro", kind: "member" },
  { id: "lena", name: "Lena Fischer", kind: "member" },
];

const LIVE_PEOPLE = [GRACE, ADA, KAI, ...MORE_PEOPLE];

export const liveParticipantIds = (count: number) =>
  Array.map(Array.take(LIVE_PEOPLE, count), ({ id }) => memberIdOf(id));

export const liveStory = (participantMemberIds: ReadonlyArray<string>) => ({
  id: LIVE_STORY_ID,
  title: "Mobile launch",
  emoji: "📱",
  audienceKind: "workspace",
  participantMemberIds,
  state: undefined,
});

export const livePerson = (memberId: string) =>
  Option.getOrUndefined(
    Option.map(
      Array.findFirst(LIVE_PEOPLE, ({ id }) => memberIdOf(id) === memberId),
      (person) => ({ ...memberRow(person), deactivated: false, presence: undefined }),
    ),
  );

export const liveActivityRows = () => {
  const from = storyActivityFrom(LIVE_NOW);

  return Array.filterMap(
    Array.makeBy(STORY_ACTIVITY_DAYS, (day) => day),
    (index) =>
      Option.map(
        Option.filter(
          Option.some(at(ACTIVITY_SHAPE, index, 0) * (index > 40 ? 2 : 1)),
          (count) => count > 0,
        ),
        (count) => ({
          id: `activity-${index}`,
          storyId: LIVE_STORY_ID,
          day: from + index * DAY_MS,
          count,
          gateKey: "story",
        }),
      ),
  );
};

export const liveSettledRows = (count: number) =>
  Array.makeBy(count, (index) => ({
    id: `settled-${index}`,
    storyId: LIVE_STORY_ID,
    memoryId: `memory-${index}`,
    createdAt: LIVE_NOW - (index + 1) * 5 * DAY_MS,
    memory: { id: `memory-${index}`, text: at(SETTLED_FACTS, index, "") },
  }));

export const liveCircle = (teamId: string) =>
  Option.getOrElse(
    Array.findFirst(LIVE_TEAMS, ({ id }) => id === teamId),
    () => LIVE_TEAM,
  );

const runReactions = (index: number) =>
  index === 2
    ? [
        reactionRow({ id: "reaction-1", emoji: "👍", person: GRACE }),
        reactionRow({ id: "reaction-2", emoji: "👍", person: LIVE_VIEWER }),
        reactionRow({ id: "reaction-3", emoji: "🚀", person: ADA }),
      ]
    : [];

export const liveRunMessages = (messageIds: ReadonlyArray<string>) =>
  Array.filterMap(messageIds, (messageId) =>
    Option.map(
      Option.fromNullable(RUN_MESSAGES[LIVE_RUN_MESSAGE_IDS.indexOf(messageId)]),
      ({ person, text }) => {
        const index = LIVE_RUN_MESSAGE_IDS.indexOf(messageId);

        return {
          ...messageSource({
            id: messageId,
            person,
            text,
            createdAt: LIVE_NOW - (RUN_MESSAGES.length - index) * 2 * MINUTE_MS,
            postId: null,
            filing: "machine",
            reactions: runReactions(index),
          }),
          teamId: LIVE_TEAM.id,
          updatedAt: LIVE_NOW,
        };
      },
    ),
  );

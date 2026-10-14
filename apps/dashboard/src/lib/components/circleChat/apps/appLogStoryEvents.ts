// i18n-ignore-file: story fixture data, not product copy
import { Array, Option } from "effect";

export interface AppLogStoryStream {
  readonly id: string;
  readonly name: string;
  readonly toolkit: string | null;
}

export const APP_LOG_STORY_STREAMS = [
  { id: "stream-deploys", name: "Deploys", toolkit: null },
  { id: "stream-github", name: "GitHub", toolkit: "github" },
  { id: "stream-linear", name: "Linear", toolkit: "linear" },
] as const satisfies ReadonlyArray<AppLogStoryStream>;

export type AppLogStoryStreamId = (typeof APP_LOG_STORY_STREAMS)[number]["id"];

export interface AppLogStoryReaction {
  readonly emoji: string;
  readonly by: ReadonlyArray<string>;
}

export interface AppLogStoryEvent {
  readonly stream: AppLogStoryStreamId;
  readonly thread: string;
  readonly title: string;
  readonly heading?: string;
  readonly paragraphs: ReadonlyArray<string>;
  readonly bullets?: ReadonlyArray<string>;
  readonly code?: string;
  readonly persona?: string;
  readonly reactions?: ReadonlyArray<AppLogStoryReaction>;
  readonly minutesAgo: number;
}

export const APP_LOG_STORY_EVENTS: ReadonlyArray<AppLogStoryEvent> = [
  {
    stream: "stream-github",
    thread: "pr-1842",
    title: "Add retry to webhook ingest #1842",
    paragraphs: ["Bruno opened pull request #1842 against main."],
    minutesAgo: 26 * 60,
  },
  {
    stream: "stream-deploys",
    thread: "deploy-481",
    title: "Deploy 481",
    paragraphs: ["Deploy 481 started on main."],
    persona: "Deploy Bot",
    minutesAgo: 25 * 60,
  },
  {
    stream: "stream-deploys",
    thread: "deploy-481",
    title: "Deploy 481",
    paragraphs: ["Deploy 481 finished. All checks passed."],
    persona: "Deploy Bot",
    minutesAgo: 24 * 60 + 48,
  },
  {
    stream: "stream-linear",
    thread: "REI-298",
    title: "Calendar invites show the wrong time zone",
    paragraphs: ["Austin created REI-298 in Calendar."],
    minutesAgo: 6 * 60,
  },
  {
    stream: "stream-linear",
    thread: "REI-311",
    title: "Search results flicker on fast typing",
    paragraphs: ["Fabia created REI-311 in Search."],
    minutesAgo: 5 * 60,
  },
  {
    stream: "stream-github",
    thread: "pr-1842",
    title: "Add retry to webhook ingest #1842",
    paragraphs: ["Review requested from Austin."],
    minutesAgo: 4 * 60,
  },
  {
    stream: "stream-github",
    thread: "pr-1842",
    title: "Add retry to webhook ingest #1842",
    paragraphs: ["Checks passed on #1842."],
    minutesAgo: 4 * 60 - 3,
  },
  {
    stream: "stream-github",
    thread: "pr-1842",
    title: "Add retry to webhook ingest #1842",
    paragraphs: ["Austin approved the changes."],
    minutesAgo: 3 * 60,
  },
  {
    stream: "stream-deploys",
    thread: "deploy-482",
    title: "Deploy 482",
    paragraphs: [
      "Deploy 482 started on main with 14 commits, including the webhook retry change, the calendar time zone fix and two dependency bumps.",
      "Migrations run first, then the API and the workers roll out together.",
    ],
    code: "pnpm db:migrate\npnpm deploy --env production --service api,worker",
    persona: "Deploy Bot",
    minutesAgo: 2 * 60,
  },
  {
    stream: "stream-linear",
    thread: "REI-311",
    title: "Search results flicker on fast typing",
    paragraphs: ["Moved to In progress by Fabia."],
    minutesAgo: 90,
  },
  {
    stream: "stream-linear",
    thread: "REI-298",
    title: "Calendar invites show the wrong time zone",
    paragraphs: ["Assigned to Austin by Fabia."],
    minutesAgo: 88,
  },
  {
    stream: "stream-github",
    thread: "pr-1842",
    title: "Add retry to webhook ingest #1842",
    paragraphs: ["Merged into main by Bruno."],
    reactions: [{ emoji: "🎉", by: ["Kai", "Fabia", "Austin"] }],
    minutesAgo: 60,
  },
  {
    stream: "stream-github",
    thread: "release-2-4",
    title: "acme/api v2.4.0",
    heading: "Highlights",
    paragraphs: [],
    bullets: ["Events group by thread key", "Faster ingest"],
    minutesAgo: 45,
  },
  {
    stream: "stream-deploys",
    thread: "deploy-482",
    title: "Deploy 482",
    paragraphs: ["Deploy 482 failed at the migrate step. The previous release is still serving."],
    persona: "Deploy Bot",
    reactions: [
      { emoji: "😬", by: ["Ada", "Kai"] },
      { emoji: "👀", by: ["Mira"] },
    ],
    minutesAgo: 40,
  },
  {
    stream: "stream-github",
    thread: "ci-main",
    title: "CI on main",
    paragraphs: ["CI started on 9f8e7d6."],
    minutesAgo: 31.6,
  },
  {
    stream: "stream-github",
    thread: "ci-main",
    title: "CI on main",
    paragraphs: ["Checks passed on 9f8e7d6 in 4m 12s."],
    minutesAgo: 31.3,
  },
  {
    stream: "stream-github",
    thread: "push-main",
    title: "Pushes to main",
    paragraphs: ["a1b2c3d feat(ingest): rate limit per stream"],
    minutesAgo: 30.9,
  },
  {
    stream: "stream-github",
    thread: "push-main",
    title: "Pushes to main",
    paragraphs: ["b2c3d4e fix: honour the retry-after header"],
    minutesAgo: 30.5,
  },
  {
    stream: "stream-github",
    thread: "push-main",
    title: "Pushes to main",
    paragraphs: ["c3d4e5f chore: bump the webhook timeout"],
    minutesAgo: 30.1,
  },
  {
    stream: "stream-linear",
    thread: "REI-298",
    title: "Calendar invites show the wrong time zone",
    paragraphs: ["Priority set to High by Austin."],
    minutesAgo: 20,
  },
  {
    stream: "stream-deploys",
    thread: "deploy-483",
    title: "Deploy 483",
    paragraphs: ["Deploy 483 started on main."],
    persona: "Deploy Bot",
    minutesAgo: 10,
  },
];

const LIVE_EVENTS: ReadonlyArray<Omit<AppLogStoryEvent, "minutesAgo">> = [
  {
    stream: "stream-deploys",
    thread: "deploy-483",
    title: "Deploy 483",
    paragraphs: ["Deploy 483 finished. All checks passed."],
    persona: "Deploy Bot",
  },
  {
    stream: "stream-github",
    thread: "pr-1851",
    title: "Debounce the app stream search #1851",
    paragraphs: ["Fabia opened pull request #1851 against main."],
  },
  {
    stream: "stream-linear",
    thread: "REI-311",
    title: "Search results flicker on fast typing",
    paragraphs: ["Moved to In review by Fabia."],
  },
  {
    stream: "stream-github",
    thread: "pr-1851",
    title: "Debounce the app stream search #1851",
    paragraphs: ["Review requested from Bruno."],
  },
];

export const appLogStoryLiveEvent = (index: number): AppLogStoryEvent => ({
  ...Option.getOrThrow(Array.get(LIVE_EVENTS, index % LIVE_EVENTS.length)),
  minutesAgo: -(index + 1),
});

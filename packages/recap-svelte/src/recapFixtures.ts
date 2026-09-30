import type { CallSummary } from "@reintersect/calls";
import type { GuestCallRecap, RecapMemberCall, RecapPerson, RecapTranscript } from "./types";
import { Array } from "effect";
import { personNames } from "./recapModel";
import { RECAP_SUMMARY_FIXTURES } from "./recapSummaryFixtures";

export { RECAP_SUMMARY_FIXTURES, type RecapSummaryFixture } from "./recapSummaryFixtures";

const STARTED_AT = Date.UTC(2026, 8, 22, 15, 0);

const person = (id: string, name: string, overrides: Partial<RecapPerson> = {}): RecapPerson => ({
  id,
  name,
  kind: "member",
  memberId: `member-${id}`,
  image: null,
  imageSrcset: undefined,
  joined: true,
  handle: null,
  ...overrides,
});

export const RECAP_PEOPLE = [
  person("ada", "Ada Lovelace", { handle: "m1" }),
  person("sam", "Sam Okafor", { handle: "m2" }),
  person("priya", "Priya Shah", { kind: "guest", memberId: null, handle: "g1" }),
];

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const segment = (seq: number, participantId: string, startSeconds: number, text: string) => ({
  id: `seg-${seq}`,
  seq,
  participantId,
  startMs: startSeconds * 1000,
  endMs: startSeconds * 1000 + 5000,
  text,
});

export const recapTranscriptFixture: RecapTranscript = {
  segments: [
    segment(
      0,
      "ada",
      4,
      "Thanks for making time. The goal today is to pick a launch date for the importer.",
    ),
    segment(1, "ada", 10, "Retries are the one thing I'm still worried about."),
    segment(2, "sam", 21, "I can add telemetry this week so we see how often they fire."),
    segment(
      3,
      "priya",
      38,
      "From the partner side, Thursday works if we get the brief by Wednesday.",
    ),
    segment(4, "ada", 52, "Then let's say Thursday, and we roll out to ten percent first."),
    segment(5, "sam", 71, "Who owns the partner brief?"),
    segment(6, "priya", 78, "I'll send it over by Friday."),
    segment(
      7,
      "ada",
      96,
      "Open question is whether support needs a heads up before the ten percent.",
    ),
  ],
  chat: [
    {
      id: "chat-1",
      participantId: "sam",
      name: "Sam Okafor",
      body: paragraph("Doc link is in the conversation."),
      text: "Doc link is in the conversation.",
      createdAt: STARTED_AT + 12 * 60_000,
      reactions: [{ emoji: "🙏", count: 2, identities: [] }],
    },
    {
      id: "chat-2",
      participantId: "priya",
      name: "Priya Shah",
      body: paragraph("Thanks, I'll share it with the partner team."),
      text: "Thanks, I'll share it with the partner team.",
      createdAt: STARTED_AT + 14 * 60_000,
      reactions: [],
    },
  ],
};

const LONG_LINES = [
  "Picking up where we left off on the importer rollout.",
  "The retry numbers from last week look better than expected.",
  "I still want a second pair of eyes on the partner brief before it goes out.",
  "Support asked whether the ten percent cohort is random or hand picked.",
  "Let's keep it random so the telemetry stays honest.",
];

const LONG_SPEAKERS = ["ada", "sam", "priya"];

const LONG_NAMES = personNames(RECAP_PEOPLE);

interface LongTranscriptOptions {
  segments: number;
  messages: number;
}

export const RECAP_LONG_CALL: LongTranscriptOptions = { segments: 2000, messages: 500 };

export const recapLongTranscriptFixture = ({
  segments,
  messages,
}: LongTranscriptOptions): RecapTranscript => ({
  segments: Array.makeBy(segments, (seq) =>
    segment(
      seq,
      LONG_SPEAKERS[Math.floor(seq / 3) % LONG_SPEAKERS.length] ?? "ada",
      seq * 6,
      `${LONG_LINES[seq % LONG_LINES.length]} (${seq})`,
    ),
  ),
  chat: Array.makeBy(messages, (index) => {
    const participantId = LONG_SPEAKERS[index % LONG_SPEAKERS.length] ?? "ada";
    const text = `Message ${index + 1}: ${LONG_LINES[index % LONG_LINES.length]}`;

    return {
      id: `long-chat-${index}`,
      participantId,
      name: LONG_NAMES.get(participantId) ?? "Someone",
      body: paragraph(text),
      text,
      createdAt: STARTED_AT + index * 20_000,
      reactions: [],
    };
  }),
});

const SUMMARY = RECAP_SUMMARY_FIXTURES.decide;

export const recapCallFixture = (overrides: Partial<RecapMemberCall> = {}): RecapMemberCall => ({
  title: "Importer launch plan",
  subtitle: "Importer rollout",
  circle: { emoji: "🚀", name: "Product" },
  startedAt: STARTED_AT,
  durationSeconds: 1452,
  status: "ready",
  degraded: false,
  degradedGapMinutes: null,
  summary: SUMMARY,
  people: RECAP_PEOPLE,
  viewerParticipantIds: ["ada"],
  ...overrides,
});

export const RECAP_LONG_SUMMARY: CallSummary = {
  ...SUMMARY,
  topics: [
    ...SUMMARY.topics,
    {
      title: "Support",
      purpose: "decide",
      items: [
        {
          _tag: "point",
          text: "The last hour settled the support heads-up.",
          details: [],
          cites: [`s${RECAP_LONG_CALL.segments - 1}`],
        },
      ],
    },
  ],
};

interface GuestRecapFixtureOptions {
  readonly long?: boolean;
  readonly summary?: CallSummary;
  readonly title?: string | null;
}

export const guestRecapFixture = ({
  long = false,
  summary = long ? RECAP_LONG_SUMMARY : SUMMARY,
  title = "Importer launch plan",
}: GuestRecapFixtureOptions = {}): GuestCallRecap => ({
  call: {
    title,
    workspaceName: "Acme",
    workspaceLogo: long ? null : "org-logos/acme.png",
    workspaceLogoTransformedAt: long ? null : Date.UTC(2026, 8, 1, 9, 30),
    startedAt: STARTED_AT,
    endedAt: STARTED_AT + 1_452_000,
    durationSeconds: long ? RECAP_LONG_CALL.segments * 6 : 1452,
    degraded: false,
    degradedGapMinutes: null,
  },
  participants: Array.map(RECAP_PEOPLE, ({ id, name, kind, joined, handle }) => ({
    id,
    name,
    kind,
    image: null,
    imageTransformedAt: null,
    joined,
    handle,
  })),
  viewerParticipantIds: ["priya"],
  summary,
});

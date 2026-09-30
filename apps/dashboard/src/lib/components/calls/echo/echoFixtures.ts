import type { CallEcho, CallEchoKind } from "$lib/components/calls/types";

const RECAP = "/circles/launch/conversation/post-story/call/call-previous/summary";

const KINDS: readonly CallEchoKind[] = ["decision", "commitment", "pastCall", "kept"];

const NO_ACTION = { memberId: null, action: null, atMs: null } as const;

export const ECHO_FIXTURES: Readonly<Record<CallEchoKind, CallEcho>> = {
  decision: {
    id: "echo-decision",
    kind: "decision",
    text: "Ship the onboarding checklist behind a flag",
    quote:
      "Let's put the checklist behind a flag so we can turn it on for the design partners first.",
    permalink: `${RECAP}?source=citation&segment=14`,
    observedAt: Date.UTC(2026, 8, 3, 14, 12),
    sourceLabel: "Call · Beta readiness · 12:04",
    ...NO_ACTION,
  },
  commitment: {
    id: "echo-commitment",
    kind: "commitment",
    text: "Grace sends the partner brief to Northwind",
    quote: "I'll send the partner brief over to Northwind before Friday.",
    permalink: "/circles/launch/conversation/post-12",
    observedAt: Date.UTC(2026, 8, 15, 9, 40),
    sourceLabel: null,
    ...NO_ACTION,
  },
  pastCall: {
    id: "echo-past-call",
    kind: "pastCall",
    text: "You spent 4 minutes on this on Sep 3's call",
    quote: "If the pricing page moves, the beta invite email has to move with it.",
    permalink: `${RECAP}?source=citation&segment=31`,
    observedAt: Date.UTC(2026, 8, 3, 14, 30),
    sourceLabel: "Call · Beta readiness · 24:40",
    ...NO_ACTION,
  },
  kept: {
    id: "echo-kept",
    kind: "kept",
    text: "Send the pricing draft to Fabia",
    quote: "I'll get the pricing draft to Fabia by the end of the week.",
    permalink: `${RECAP}?source=citation&segment=52`,
    observedAt: Date.UTC(2026, 8, 17, 16, 5),
    sourceLabel: "Call · Pricing sync · 31:18",
    ...NO_ACTION,
  },
  missing: {
    id: "echo-missing",
    kind: "missing",
    text: "Nadia owns billing and isn't here",
    quote: "Before we touch billing again we should hear what Nadia thinks.",
    permalink: null,
    observedAt: Date.UTC(2026, 8, 27, 14, 22),
    sourceLabel: null,
    memberId: "member-nadia",
    action: "askToJoin",
    atMs: null,
  },
  guest: {
    id: "echo-guest",
    kind: "guest",
    text: "Last call with Alex · Sep 2: asked for SSO, you promised a timeline by Sep 20",
    quote: "We'll come back with an SSO timeline by the twentieth.",
    permalink: `${RECAP}?source=citation&segment=8`,
    observedAt: Date.UTC(2026, 8, 2, 10, 15),
    sourceLabel: "Call · Northwind onboarding · 8:12",
    ...NO_ACTION,
  },
  request: {
    id: "echo-request",
    kind: "request",
    text: "Get the Q2 numbers",
    quote: "Can we get the Q2 numbers before we decide?",
    permalink: "/circles/launch/conversation/post-story/call/call-story/summary?segment=41",
    observedAt: Date.UTC(2026, 8, 27, 14, 31),
    sourceLabel: "Grace asked",
    memberId: null,
    action: "doIt",
    atMs: 1_860_000,
  },
  figure: {
    id: "echo-figure",
    kind: "figure",
    text: "Alex quoted $18 per seat per month",
    quote: "We can do eighteen dollars a seat, per month, on the annual plan.",
    permalink: `${RECAP}?source=citation&segment=22`,
    observedAt: Date.UTC(2026, 8, 2, 15, 18),
    sourceLabel: "Call · Northwind pricing · 18:04",
    ...NO_ACTION,
  },
  consistency: {
    id: "echo-consistency",
    kind: "consistency",
    text: "You told Accel monthly churn is 3%",
    quote: "Monthly churn is sitting right around three percent.",
    permalink: `${RECAP}?source=citation&segment=37`,
    observedAt: Date.UTC(2026, 8, 22, 11, 30),
    sourceLabel: "Call · Accel partner meeting · 22:40",
    ...NO_ACTION,
  },
};

export const LONG_ECHO: CallEcho = {
  ...ECHO_FIXTURES.decision,
  id: "echo-long",
  text: "Pricing page copy stays frozen until the beta opens, and the invite email waits for the design partner calls to finish",
  quote: null,
};

export const ECHO_LIST: readonly CallEcho[] = [
  ECHO_FIXTURES.kept,
  ECHO_FIXTURES.pastCall,
  ECHO_FIXTURES.commitment,
  ECHO_FIXTURES.decision,
];

export const ECHO_LIST_WITH_ROOM: readonly CallEcho[] = [
  ECHO_FIXTURES.request,
  ECHO_FIXTURES.missing,
  ECHO_FIXTURES.consistency,
  ECHO_FIXTURES.figure,
  ECHO_FIXTURES.guest,
  ...ECHO_LIST,
];

export const ECHO_REQUESTS = {
  deck: {
    ...ECHO_FIXTURES.request,
    id: "echo-request-deck",
    text: "Pull last quarter's churn by plan for the board deck",
    quote: "Could someone pull churn by plan before the board deck goes out?",
    sourceLabel: "Alan asked",
    atMs: 1_920_000,
  },
  brief: {
    ...ECHO_FIXTURES.request,
    id: "echo-request-brief",
    text: "Draft the Northwind partner brief",
    quote: "Can we get a first draft of the Northwind brief today?",
    sourceLabel: "Fabia asked",
    atMs: 1_980_000,
  },
} satisfies Readonly<Record<string, CallEcho>>;

export const ECHO_MIXED_LIST: readonly CallEcho[] = [
  ECHO_FIXTURES.request,
  ECHO_FIXTURES.missing,
  ECHO_REQUESTS.deck,
  ECHO_FIXTURES.guest,
  ECHO_REQUESTS.brief,
  ECHO_FIXTURES.kept,
  ECHO_FIXTURES.pastCall,
  ECHO_FIXTURES.commitment,
  LONG_ECHO,
];

export const nextEcho = (index: number): CallEcho => {
  const base = ECHO_FIXTURES[KINDS[index % KINDS.length] ?? "decision"];

  return { ...base, id: `${base.id}-${index}` };
};

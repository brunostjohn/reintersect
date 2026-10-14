import type { LabAmbient, LabCall, LabCircle, LabPerson, LabStack } from "./types";

const person = (id: string, name: string): LabPerson => ({ id, name, kind: "person" });

export const MAYA = person("lab-maya", "Maya Chen");
export const THEO = person("lab-theo", "Theo Brandt");
export const KAI = person("lab-kai", "Kai Okafor");
export const ANA = person("lab-ana", "Ana Ruiz");
export const PRIYA = person("lab-priya", "Priya Nair");
export const FABIA = person("lab-fabia", "Fabia Rossi");
export const REINTERSECT: LabPerson = { id: "lab-reintersect", name: "Reintersect", kind: "agent" };

const circle = (id: string, name: string, emoji: string): LabCircle => ({ id, name, emoji });

export const PRODUCT = circle("lab-product", "Product", "🚀");
export const BRAND = circle("lab-brand", "Brand", "🎨");
export const PLATFORM = circle("lab-platform", "Platform", "🛠️");
export const PARTNERS = circle("lab-partners", "Partners", "🤝");
export const HIRING = circle("lab-hiring", "Hiring", "🌱");

const base = {
  whereItStands: null,
  lead: null,
  newCount: 0,
  primary: null,
  state: "new",
  titleByMachine: true,
} as const;

export const WAITING: LabStack = {
  ...base,
  id: "stack-waiting",
  tier: "needsYou",
  reason: { kind: "waitingOnYou", person: MAYA },
  circle: PRODUCT,
  title: "Annual plan discount for the launch",
  subject: { kind: "conversation", phase: "waiting", waitingOnYou: true },
  whereItStands: "Copy is ready. The 20% annual discount needs your yes before Thursday.",
  lead: "@Sam can you confirm 20% off annual before we ship the pricing page?",
  people: [MAYA, THEO, KAI],
  events: [
    {
      kind: "message",
      id: "w1",
      person: THEO,
      text: "Stripe coupon is set up for 20%. I can flip it any time.",
      at: "9:20",
    },
    {
      kind: "message",
      id: "w2",
      person: KAI,
      text: "Fine by me if finance is fine with it.",
      at: "9:31",
    },
    { kind: "status", id: "w3", phase: "waiting", waitingOnYou: true, at: "9:40" },
    {
      kind: "message",
      id: "w4",
      person: MAYA,
      text: "@Sam can you confirm 20% off annual before we ship the pricing page?",
      at: "9:41",
      toYou: true,
    },
  ],
  newCount: 3,
  updatedAt: "9:41",
  primary: "answer",
};

export const MENTION: LabStack = {
  ...base,
  id: "stack-mention",
  tier: "needsYou",
  reason: { kind: "mentioned", person: THEO },
  circle: PLATFORM,
  title: "Retry limit for big Slack imports",
  subject: { kind: "conversation", phase: "discussing", waitingOnYou: false },
  lead: "@Sam do we keep the 3 retry limit or raise it for exports over 2 GB?",
  people: [THEO, PRIYA],
  events: [
    {
      kind: "message",
      id: "m1",
      person: PRIYA,
      text: "Two imports hit the limit overnight, both over 2 GB.",
      at: "8:58",
    },
    {
      kind: "message",
      id: "m2",
      person: THEO,
      text: "@Sam do we keep the 3 retry limit or raise it for exports over 2 GB?",
      at: "9:12",
      toYou: true,
    },
  ],
  newCount: 2,
  updatedAt: "9:12",
  primary: "reply",
};

export const AGREED: LabStack = {
  ...base,
  id: "stack-agreed",
  tier: "needsYou",
  reason: { kind: "agreed" },
  circle: BRAND,
  title: "Wordmark weight for the app icon",
  subject: { kind: "conversation", phase: "agreed", waitingOnYou: false },
  whereItStands: "Everyone landed on the medium weight with the tighter tracking.",
  people: [MAYA, KAI, THEO],
  events: [
    {
      kind: "message",
      id: "a1",
      person: MAYA,
      text: "Medium with -1% tracking reads best at 16px.",
      at: "Yesterday",
    },
    { kind: "message", id: "a2", person: KAI, text: "Agreed, ship it.", at: "8:40" },
    { kind: "status", id: "a3", phase: "agreed", at: "8:41" },
  ],
  newCount: 2,
  updatedAt: "8:41",
  primary: "makeDecision",
};

export const AGENT_INPUT: LabStack = {
  ...base,
  id: "stack-agent-input",
  tier: "needsYou",
  reason: { kind: "agentNeedsInput", person: REINTERSECT },
  circle: PRODUCT,
  title: "October changelog",
  subject: { kind: "conversation", phase: "doing", waitingOnYou: false },
  lead: "Should the changelog mention the pricing change now, or wait for Thursday?",
  people: [REINTERSECT, KAI],
  events: [
    {
      kind: "run",
      id: "r1",
      person: REINTERSECT,
      text: "Drafted 9 entries from merged pull requests.",
      at: "8:15",
    },
    {
      kind: "run",
      id: "r2",
      person: REINTERSECT,
      text: "Should the changelog mention the pricing change now, or wait for Thursday?",
      at: "8:16",
    },
  ],
  newCount: 1,
  updatedAt: "8:16",
  primary: "answer",
};

export const DIRECT: LabStack = {
  ...base,
  id: "stack-direct",
  subject: { kind: "dm" },
  tier: "needsYou",
  reason: { kind: "direct", person: ANA },
  circle: null,
  title: "Ana Ruiz",
  titleByMachine: false,
  lead: "Can you sign the Lisbon venue contract today? They hold the date until 5.",
  people: [ANA],
  events: [
    {
      kind: "message",
      id: "d1",
      person: ANA,
      text: "Venue sent the contract back with our changes.",
      at: "7:52",
    },
    {
      kind: "message",
      id: "d2",
      person: ANA,
      text: "Can you sign the Lisbon venue contract today? They hold the date until 5.",
      at: "7:53",
      toYou: true,
    },
  ],
  newCount: 2,
  updatedAt: "7:53",
  primary: "reply",
};

export const DECIDED: LabStack = {
  ...base,
  id: "stack-decided",
  tier: "worthKnowing",
  reason: { kind: "decided", person: KAI },
  circle: PRODUCT,
  title: "Pricing page launch date",
  subject: { kind: "conversation", phase: "decided", waitingOnYou: false },
  whereItStands: "Launching Thursday 16 October. Monthly stays at €12.",
  people: [KAI, MAYA, THEO],
  events: [
    {
      kind: "message",
      id: "dc1",
      person: KAI,
      text: "Thursday it is. Nobody wants a Friday launch.",
      at: "Yesterday",
    },
    {
      kind: "decision",
      id: "dc2",
      title: "Launch the pricing page on Thursday 16 October",
      statement: "We launch Thursday. Monthly stays at €12 and annual gets the launch discount.",
      at: "Yesterday",
    },
  ],
  newCount: 1,
  updatedAt: "Yesterday",
  primary: "readDecision",
};

const IMPORT_MESSAGES = [
  ["Chunking at 50 MB keeps memory under 400 MB.", THEO],
  ["Can we keep the progress bar honest with chunks?", PRIYA],
  ["Yes, it counts messages, not bytes.", THEO],
  ["Draft PR is up, 6 files.", THEO],
  ["Tried it on the Northwind export. 11 minutes, no retries.", PRIYA],
  ["Nice. Ship behind the flag?", KAI],
  ["Flag is on for us only.", THEO],
  ["I'll watch the overnight imports.", PRIYA],
] as const;

export const IN_MOTION: LabStack = {
  ...base,
  id: "stack-in-motion",
  tier: "worthKnowing",
  reason: { kind: "inConversation" },
  circle: PLATFORM,
  title: "Memory limits on Slack imports",
  subject: { kind: "conversation", phase: "doing", waitingOnYou: false },
  whereItStands:
    "Theo is splitting imports into 50 MB chunks. The draft PR is up and on for the team only.",
  people: [THEO, PRIYA, KAI],
  events: [
    ...IMPORT_MESSAGES.map(([text, author], index) => ({
      kind: "message" as const,
      id: `im${index}`,
      person: author,
      text,
      at: `8:${String(index * 6 + 2).padStart(2, "0")}`,
    })),
    { kind: "status", id: "im-status", phase: "doing", at: "8:30" },
  ],
  newCount: 9,
  updatedAt: "8:44",
};

export const CALL_SUMMARY: LabStack = {
  ...base,
  id: "stack-call",
  tier: "worthKnowing",
  reason: { kind: "callSummary" },
  circle: PARTNERS,
  title: "Partner sync with Northwind",
  subject: { kind: "conversation", phase: "agreed", waitingOnYou: false },
  whereItStands: "Northwind pilots in November. You own the partner brief, due Friday.",
  people: [FABIA, KAI],
  events: [
    {
      kind: "call",
      id: "c1",
      title: "Partner sync with Northwind",
      text: "32 minutes, 4 topics. Agreed on a November pilot with two teams.",
      at: "Yesterday",
    },
  ],
  newCount: 1,
  updatedAt: "Yesterday",
  primary: "openSummary",
};

export const AGENT_DONE: LabStack = {
  ...base,
  id: "stack-agent-done",
  tier: "worthKnowing",
  reason: { kind: "agentFinished", person: REINTERSECT },
  circle: PLATFORM,
  title: "Draft PR for chunked Slack imports",
  subject: { kind: "conversation", phase: "doing", waitingOnYou: false },
  people: [REINTERSECT, THEO],
  events: [
    {
      kind: "run",
      id: "ad1",
      person: REINTERSECT,
      text: "Opened a draft pull request with 6 changed files and passing checks.",
      at: "8:20",
    },
  ],
  newCount: 1,
  updatedAt: "8:20",
  primary: "review",
};

export const DONE_SEEN: LabStack = {
  ...base,
  id: "stack-done-seen",
  tier: "worthKnowing",
  reason: { kind: "inConversation" },
  circle: BRAND,
  title: "Export sizes for the wordmark",
  subject: { kind: "conversation", phase: "done", waitingOnYou: false },
  whereItStands: "SVG, 512 and 1024 PNGs are in the shared drive.",
  people: [MAYA],
  events: [{ kind: "status", id: "ds1", phase: "done", at: "Mon" }],
  updatedAt: "Mon",
  state: "seen",
};

export const SNOOZED: LabStack = {
  ...base,
  id: "stack-snoozed",
  tier: "needsYou",
  reason: { kind: "repliedToYou", person: PRIYA },
  circle: HIRING,
  title: "Interview loop for the design lead",
  subject: { kind: "conversation", phase: "discussing", waitingOnYou: false },
  lead: "I can take the portfolio review if you run the final call.",
  people: [PRIYA, MAYA],
  events: [
    {
      kind: "message",
      id: "s1",
      person: PRIYA,
      text: "I can take the portfolio review if you run the final call.",
      at: "Yesterday",
      toYou: true,
    },
  ],
  newCount: 1,
  updatedAt: "Yesterday",
  primary: "reply",
  state: "snoozed",
  snoozedUntil: "tomorrow at 9:00",
};

export const PROMISE: LabStack = {
  ...base,
  id: "stack-promise",
  tier: "needsYou",
  reason: { kind: "promiseDue", due: "Friday" },
  circle: PARTNERS,
  title: "Partner brief for Northwind",
  subject: { kind: "conversation", phase: "doing", waitingOnYou: false },
  whereItStands: "Fabia is waiting on the brief to book the pilot kickoff.",
  people: [FABIA],
  events: [
    {
      kind: "message",
      id: "p1",
      person: FABIA,
      text: "Once the brief is in I'll book the kickoff.",
      at: "Yesterday",
    },
  ],
  updatedAt: "Yesterday",
  primary: "reply",
  state: "seen",
};

export const FOLLOWING: LabStack = {
  ...base,
  id: "stack-following",
  tier: "ambient",
  reason: { kind: "followingCircle" },
  circle: BRAND,
  title: "Launch email subject line",
  subject: { kind: "conversation", phase: "discussing", waitingOnYou: false },
  people: [MAYA, ANA],
  events: [
    {
      kind: "message",
      id: "f1",
      person: ANA,
      text: "Shorter is better. 'Pricing that grows with you' tested well.",
      at: "9:05",
    },
  ],
  newCount: 4,
  updatedAt: "9:05",
};

export const NEEDS_YOU = [WAITING, MENTION, AGREED, AGENT_INPUT, DIRECT] as const;

export const WORTH_KNOWING = [DECIDED, IN_MOTION, CALL_SUMMARY, AGENT_DONE, DONE_SEEN] as const;

export const AMBIENT: ReadonlyArray<LabAmbient> = [
  { circle: PLATFORM, messages: 22, conversations: 4 },
  { circle: BRAND, messages: 14, conversations: 3 },
  { circle: HIRING, messages: 5, conversations: 1 },
];

export const CALL_SOON: LabCall = {
  id: "call-pricing",
  title: "Pricing review",
  circle: PRODUCT,
  startsIn: "in 8 min",
  live: false,
  people: [KAI, MAYA, THEO],
};

export const ONE_ITEM: LabStack = {
  ...DIRECT,
  id: "stack-one",
  lead: null,
  events: [
    {
      kind: "message",
      id: "o1",
      person: ANA,
      text: "Can you sign the Lisbon venue contract today? They hold the date until 5.",
      at: "7:53",
      toYou: true,
    },
  ],
  newCount: 1,
};

export const READ_STACK: LabStack = { ...MENTION, id: "stack-read", state: "seen", newCount: 0 };

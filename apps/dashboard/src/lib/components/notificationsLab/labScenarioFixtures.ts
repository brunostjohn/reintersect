import type { LabAmbient, LabCircle, LabPerson, LabStack } from "./types";
import {
  AGENT_DONE,
  AGENT_INPUT,
  AGREED,
  AMBIENT,
  ANA,
  BRAND,
  CALL_SUMMARY,
  DECIDED,
  DIRECT,
  DONE_SEEN,
  FABIA,
  FOLLOWING,
  HIRING,
  IN_MOTION,
  KAI,
  MAYA,
  MENTION,
  PARTNERS,
  PLATFORM,
  PRIYA,
  PRODUCT,
  PROMISE,
  REINTERSECT,
  SNOOZED,
  THEO,
  WAITING,
} from "./labFixtures";

export const OPS: LabCircle = { id: "lab-ops", name: "Ops", emoji: "🧾" };

export const TODAY_DONE: ReadonlyArray<LabStack> = [
  { ...DONE_SEEN, id: "done-1", state: "seen" },
  { ...FOLLOWING, id: "done-2", tier: "worthKnowing", state: "seen", newCount: 0 },
];

export type LoopLaneKind = "waiting" | "agreed" | "doing" | "closed";

export interface LoopLane {
  readonly kind: LoopLaneKind;
  readonly stacks: ReadonlyArray<LabStack>;
}

export const LOOP_LANES: ReadonlyArray<LoopLane> = [
  { kind: "waiting", stacks: [WAITING, AGENT_INPUT, MENTION, PROMISE] },
  { kind: "agreed", stacks: [AGREED, CALL_SUMMARY] },
  { kind: "doing", stacks: [IN_MOTION, AGENT_DONE] },
  { kind: "closed", stacks: [DECIDED, DONE_SEEN] },
];

export interface RoomCounts {
  readonly waitingOnYou: number;
  readonly agreed: number;
  readonly new: number;
  readonly done: number;
}

export interface Room {
  readonly circle: LabCircle;
  readonly counts: RoomCounts;
  readonly stacks: ReadonlyArray<LabStack>;
}

export const ROOMS: ReadonlyArray<Room> = [
  {
    circle: PRODUCT,
    counts: { waitingOnYou: 1, agreed: 0, new: 4, done: 0 },
    stacks: [DECIDED],
  },
  {
    circle: PLATFORM,
    counts: { waitingOnYou: 0, agreed: 0, new: 6, done: 1 },
    stacks: [IN_MOTION, AGENT_DONE],
  },
  { circle: BRAND, counts: { waitingOnYou: 0, agreed: 1, new: 3, done: 1 }, stacks: [DONE_SEEN] },
  {
    circle: PARTNERS,
    counts: { waitingOnYou: 0, agreed: 1, new: 1, done: 0 },
    stacks: [CALL_SUMMARY],
  },
];

export const QUIET_CIRCLES: ReadonlyArray<LabCircle> = [HIRING, OPS];

export const ROOMS_GLOBAL: ReadonlyArray<LabStack> = [
  WAITING,
  DIRECT,
  AGENT_INPUT,
  MENTION,
  AGREED,
];

export type BriefSectionKind = "needsYou" | "agents" | "decided" | "agreed" | "moved";

export interface BriefSentence {
  readonly id: string;
  readonly section: BriefSectionKind;
  readonly text: string;
  readonly sure: boolean;
  readonly circle: LabCircle | null;
  readonly people: ReadonlyArray<LabPerson>;
  readonly messages: number;
  readonly stack: LabStack;
}

export const BRIEF_SINCE = "Friday 6:12 pm";

export const BRIEF_MESSAGES = 64;

export const BRIEF: ReadonlyArray<BriefSentence> = [
  {
    id: "b1",
    section: "needsYou",
    text: "Maya needs your yes on 20% off annual before Thursday's pricing launch. Theo already set up the coupon.",
    sure: true,
    circle: PRODUCT,
    people: [MAYA, THEO, KAI],
    messages: 4,
    stack: WAITING,
  },
  {
    id: "b2",
    section: "needsYou",
    text: "Ana asked you to sign the Lisbon venue contract. They hold the date until 5 today.",
    sure: true,
    circle: null,
    people: [ANA],
    messages: 2,
    stack: { ...DIRECT, circle: null },
  },
  {
    id: "b3",
    section: "decided",
    text: "Kai made it a decision: the pricing page launches Thursday 16 October, and monthly stays at €12.",
    sure: true,
    circle: PRODUCT,
    people: [KAI, MAYA],
    messages: 11,
    stack: DECIDED,
  },
  {
    id: "b4",
    section: "agreed",
    text: "Brand agreed on the medium wordmark weight. Nobody has made it a decision yet.",
    sure: true,
    circle: BRAND,
    people: [MAYA, KAI, THEO],
    messages: 9,
    stack: AGREED,
  },
  {
    id: "b5",
    section: "moved",
    text: "Platform is splitting Slack imports into 50 MB chunks, and Reintersect opened a draft PR for it.",
    sure: true,
    circle: PLATFORM,
    people: [THEO, PRIYA, REINTERSECT],
    messages: 17,
    stack: IN_MOTION,
  },
  {
    id: "b6",
    section: "moved",
    text: "Hiring talked about the design lead interview loop.",
    sure: false,
    circle: HIRING,
    people: [PRIYA, MAYA, FABIA],
    messages: 21,
    stack: SNOOZED,
  },
];

export interface RiverDigest {
  readonly id: string;
  readonly circle: LabCircle;
  readonly moved: number;
  readonly decided: number;
}

export const RIVER_NOW: ReadonlyArray<LabStack> = [FOLLOWING, IN_MOTION];

export const RIVER_EARLIER: ReadonlyArray<LabStack> = [AGENT_DONE, CALL_SUMMARY];

export const RIVER_YESTERDAY: ReadonlyArray<RiverDigest> = [
  { id: "ry1", circle: PRODUCT, moved: 3, decided: 1 },
  { id: "ry2", circle: BRAND, moved: 2, decided: 0 },
];

export const RIVER_WEEK: ReadonlyArray<RiverDigest> = [
  { id: "rw1", circle: PLATFORM, moved: 7, decided: 2 },
  { id: "rw2", circle: HIRING, moved: 2, decided: 0 },
  { id: "rw3", circle: OPS, moved: 1, decided: 0 },
];

export const RIVER_PINNED: ReadonlyArray<LabStack> = [WAITING, DIRECT, AGREED];

export const AMBIENT_WIDE: ReadonlyArray<LabAmbient> = [
  ...AMBIENT,
  { circle: PARTNERS, messages: 3, conversations: 1 },
  { circle: OPS, messages: 2, conversations: 1 },
];

import type { Picture } from "@sveltejs/enhanced-img";

export type PersonId = "maya" | "leo" | "sam" | "priya";

export interface StoryPerson {
  id: PersonId;
  name: string;
  firstName: string;
  role: string;
  avatar: Picture | null;
}

export type CircleId = "general" | "product" | "data" | "design" | "engineering";

export interface StoryCircle {
  id: CircleId;
  name: string;
  emoji: string;
}

export type PeerLogoId = "kestrel" | "orbit" | "northwind";

export interface StoryExternalCircle {
  id: string;
  peer: string;
  logo: PeerLogoId;
  name: string;
  source: "slack" | "discord" | "reintersect";
}

export interface StoryAgentChat {
  id: string;
  title: string;
}

export type StoryPhase =
  | "discussing"
  | "waiting"
  | "agreed"
  | "decided"
  | "doing"
  | "done"
  | "quiet";

export type ConversationId =
  | "checklist"
  | "intercom"
  | "pricingFaq"
  | "changelog"
  | "agencyTemplates"
  | "alertDigest"
  | "welcomeEmail"
  | "linearConnect"
  | "dropOff"
  | "darkMode"
  | "mobilePush"
  | "docsRename"
  | "soc2"
  | "calendarSync"
  | "churnInterviews"
  | "publicRoadmap"
  | "standupNotes"
  | "freePlanSeats"
  | "iosBeta"
  | "boardLoad"
  | "emptyStates"
  | "inviteCopy"
  | "csvExport"
  | "shortcutsSheet"
  | "slackThreads"
  | "billingTimezone"
  | "boardFilters"
  | "zapier"
  | "kestrelSso"
  | "a11yAudit"
  | "weeklyDigest"
  | "onboardingVideo"
  | "officeHours"
  | "legacyKeys"
  | "lastReply"
  | "secondDesigner"
  | "crossSearch"
  | "releaseNotes"
  | "importProgress"
  | "twoFactor"
  | "pricingPage"
  | "weeklyActives"
  | "signupSources"
  | "trackingPlan"
  | "dashboardSlow"
  | "trialLength";

export type StoryPresence = "online" | "idle";

export interface StoryConversation {
  id: ConversationId;
  circle: CircleId;
  title: string;
  whereItStands: string;
}

export type StoryAuthor = { kind: "person"; person: PersonId } | { kind: "reintersect" };

export type ReferenceId = "dropOff" | "decision" | "leoMessage" | "pullRequest";

export type MessageSegment =
  | { kind: "text"; text: string }
  | { kind: "mention"; label: string }
  | { kind: "reference"; reference: ReferenceId };

export interface StoryReaction {
  emoji: string;
  people: readonly PersonId[];
}

export interface StoryMessage {
  id: string;
  circle: CircleId;
  author: StoryAuthor;
  time: string;
  body: readonly MessageSegment[];
  conversation: ConversationId | null;
  replyTo?: string;
  reactions?: readonly StoryReaction[];
  attachment?: SheetId;
  pullRequest?: boolean;
}

export interface SheetRow {
  step: string;
  started: number;
  finished: number;
  rate: string;
}

export type SheetId = "funnel" | "trials";

export interface StorySheet {
  id: SheetId;
  fileName: string;
  extension: "XLSX" | "CSV";
  size: string;
  sheets: readonly string[];
  header: readonly [string, string, string, string];
  rows: readonly SheetRow[];
  rawRows: readonly (readonly string[])[];
}

export type HintSourceGlyph = "message" | "decision" | "call" | "memory";

export interface StoryHint {
  messageId: string;
  answer: string;
  sources: readonly { glyph: HintSourceGlyph; label: string; target: string }[];
}

export interface StoryBoardCard {
  conversation: ConversationId;
  phase: Exclude<StoryPhase, "quiet">;
  waitingOn?: PersonId;
  people: readonly PersonId[];
  time: string;
  minutesAgo: number;
}

export interface StoryPaneThread {
  earlier: readonly StoryMessage[];
  today: readonly StoryMessage[];
}

export interface StoryDecision {
  title: string;
  summary: string;
  eventTime: string;
  contributors: readonly PersonId[];
  actionItems: readonly { person: PersonId; statement: string }[];
  context: { heading: string; text: string; citedSpan: string; citedMessageId: string };
  alternatives: readonly { disposition: "Rejected"; statement: string; reason: string }[];
}

export interface StoryNudge {
  conversation: ConversationId;
  statement: string;
}

export interface StoryWhy {
  messageId: string;
  status: string;
  setBy: string;
  time: string;
}

export interface StoryRunActivity {
  id: string;
  label: string;
  diff?: { added: number; removed: number };
}

export type StoryHarness = "claudeCode" | "codex";

export interface StoryRunSettings {
  harness: StoryHarness;
  model: string;
  shortModel: string;
  effort: string;
}

export interface StoryRun {
  id: string;
  startedBy: PersonId;
  settings: StoryRunSettings;
  stateLines: { starting: string; reading: string; done: string };
  opening: string;
  activities: readonly StoryRunActivity[];
  result: string;
  teammateMessages: readonly {
    id: string;
    person: PersonId;
    text: string;
    reactions?: readonly StoryReaction[];
  }[];
}

export interface StoryPullRequest {
  repository: string;
  number: number;
  title: string;
  description: string;
  baseBranch: string;
  headBranch: string;
  stateLine: string;
  author: PersonId;
}

export interface StoryReference {
  id: ReferenceId;
  glyph: "conversation" | "decision" | "message";
  label: string;
  preview?: { title: string; summary: string };
}

export type StoryCallItemKind = "agreed" | "action" | "ask";

export interface StoryCallLine {
  id: string;
  person: PersonId;
  text: string;
}

export interface StoryCallItem {
  id: string;
  kind: StoryCallItemKind;
  text: string;
  owner?: PersonId;
  lineId: string;
}

export interface StoryCallEcho {
  kind: "settled";
  text: string;
  observed: string;
}

export interface StoryCallFollowUp {
  id: string;
  kind: "commitment" | "figure";
  text: string;
  meta: string;
  lineId: string;
}

export interface StoryCallRequest {
  itemId: string;
  startedBy: PersonId;
}

export interface StoryCallTopic {
  conversation: ConversationId;
  phase: StoryPhase;
}

export interface StoryCallRecap {
  headline: string;
  overview: string;
  agreed: number;
  nextSteps: number;
  openQuestions: number;
}

export interface StoryCall {
  id: string;
  circle: CircleId;
  title: string;
  startedBy: PersonId;
  startedAt: string;
  duration: string;
  people: readonly PersonId[];
  lines: readonly StoryCallLine[];
  echo: StoryCallEcho;
  followUps: readonly StoryCallFollowUp[];
  request: StoryCallRequest;
  items: readonly StoryCallItem[];
  recap: StoryCallRecap;
  topics: readonly StoryCallTopic[];
}

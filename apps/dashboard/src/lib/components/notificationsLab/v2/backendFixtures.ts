// i18n-ignore-file: storybook fixtures drawn from the circle chat pane scripts
import type { ConversationSpec } from "$lib/components/circleChat/pane/paneStoryFixtures";
import type {
  ConversationPhase,
  LabCircle,
  LabEvent,
  LabPerson,
  LabReason,
  LabStack,
} from "$lib/components/notificationsLab/types";
import type { ActivityItem } from "./types";
import { Array } from "effect";
import { conversationMessages, personIn } from "$lib/components/circleChat/pane/paneStoryFixtures";
import {
  AGREED_AGAIN,
  DISCUSSING,
  LONG_HISTORY,
  STARTED_AS_POST,
  WAITING_ON_YOU,
} from "$lib/components/circleChat/pane/paneStorySpecs";
import { memberIdOf } from "$lib/story/chatPlayground/chatRowFixtures";

const CLOCK = new Intl.DateTimeFormat("en-GB", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

const PREVIEW_DEPTH = 4;

export const BACKEND: LabCircle = { id: "lab-backend", name: "Backend", emoji: "🛠️" };

const scriptPerson = (spec: ConversationSpec, id: string): LabPerson => ({
  id: memberIdOf(id),
  name: personIn(spec.script, id).name,
  kind: "person",
});

export const ADA = scriptPerson(WAITING_ON_YOU, "ada");
export const THEO = scriptPerson(WAITING_ON_YOU, "theo");
export const JUNO = scriptPerson(WAITING_ON_YOU, "juno");
export const MIRA = scriptPerson(WAITING_ON_YOU, "mira");

const clockOf = (spec: ConversationSpec, atMs: number) =>
  CLOCK.format(Date.parse(spec.script.startAt) + atMs);

const titleOf = (spec: ConversationSpec) =>
  spec.script.conversations.find((conversation) => conversation.key === spec.key)?.title ??
  spec.key;

const previewWindow = (spec: ConversationSpec, landOn: string) => {
  const messages = conversationMessages(spec);
  const index = messages.findIndex((message) => message.id === landOn);

  return messages.slice(Math.max(0, index - PREVIEW_DEPTH + 1), index + 1);
};

interface ConversationItemOptions {
  readonly spec: ConversationSpec;
  readonly landOn: string;
  readonly tier: LabStack["tier"];
  readonly reason: LabReason;
  readonly phase: ConversationPhase;
  readonly whereItStands?: string;
  readonly primary?: LabStack["primary"];
  readonly newCount: number;
}

const conversationItem = ({
  spec,
  landOn,
  tier,
  reason,
  phase,
  whereItStands,
  primary = null,
  newCount,
}: ConversationItemOptions): ActivityItem => {
  const window = previewWindow(spec, landOn);
  const events = Array.map(
    window,
    (message): LabEvent => ({
      kind: "message",
      id: message.id,
      person: scriptPerson(spec, message.authorId),
      text: message.text,
      at: clockOf(spec, message.atMs),
      toYou: message.id === landOn,
    }),
  );
  const authors = Array.map(window, (message) => scriptPerson(spec, message.authorId));
  const people = Array.dedupeWith(authors, (first, second) => first.id === second.id);

  return {
    stack: {
      id: `v2-${spec.key}`,
      subject: { kind: "conversation", phase, waitingOnYou: reason.kind === "waitingOnYou" },
      tier,
      reason,
      circle: BACKEND,
      title: titleOf(spec),
      titleByMachine: spec.titleSource === "machine",
      whereItStands: whereItStands ?? spec.whereStands,
      lead: null,
      people,
      events,
      newCount,
      updatedAt: events.at(-1)?.at ?? "",
      primary,
      state: "new",
    },
    target: { kind: "conversation", spec, messageId: landOn },
  };
};

export const RATE_LIMITS = conversationItem({
  spec: WAITING_ON_YOU,
  landOn: "w067",
  tier: "needsYou",
  reason: { kind: "waitingOnYou", person: ADA },
  phase: "waiting",
  primary: "answer",
  newCount: 4,
});

export const WEBHOOKS_AGREED = conversationItem({
  spec: AGREED_AGAIN,
  landOn: "w059",
  tier: "needsYou",
  reason: { kind: "agreed" },
  phase: "agreed",
  primary: "makeDecision",
  newCount: 3,
});

export const SDK_RELEASE = conversationItem({
  spec: DISCUSSING,
  landOn: "w032",
  tier: "worthKnowing",
  reason: { kind: "mentioned", person: THEO },
  phase: "discussing",
  whereItStands: "Juno answered for you: retries on 429s are in 0.9, with backoff and jitter.",
  newCount: 2,
});

export const DEPLOY_QUEUE = conversationItem({
  spec: LONG_HISTORY,
  landOn: "w076",
  tier: "worthKnowing",
  reason: { kind: "inConversation" },
  phase: "done",
  newCount: 2,
});

export const PG_POOL = conversationItem({
  spec: STARTED_AS_POST,
  landOn: "w063",
  tier: "worthKnowing",
  reason: { kind: "inConversation" },
  phase: "doing",
  newCount: 5,
});

export const BACKEND_PANE_SPECS: ReadonlyArray<ConversationSpec> = [
  WAITING_ON_YOU,
  DISCUSSING,
  AGREED_AGAIN,
  LONG_HISTORY,
  STARTED_AS_POST,
];

import type { CircleStatusIcon, ConversationStatusCause } from "@reintersect/effect/schema";
import type {
  ChatAuthor,
  CitedMessage,
  ConversationLabel,
  ConversationPhase,
  StatusChip,
  StatusSetter,
} from "$lib/components/circleChat/types";

export const STORY_NOW = Date.now();

const MINUTE = 60_000;

export const minutesAgo = (minutes: number) => STORY_NOW - minutes * MINUTE;

export const member = (id: string, name: string): ChatAuthor => ({
  actorId: `actor-${id}`,
  name,
  shortName: name.split(" ")[0] ?? name,
  isViewer: false,
  identity: {
    kind: "member",
    id: `actor-${id}`,
    name,
    subtitle: null,
    avatarId: `member-${id}`,
    user: { id: `user-${id}`, name, image: null },
    href: `/people/member-${id}`,
  },
});

export const ADA = member("ada", "Ada Okafor");
export const KAI = member("kai", "Kai Brennan");
export const MIRA = member("mira", "Mira Santos");
export const THEO: ChatAuthor = { ...member("theo", "Theo Lindqvist"), isViewer: true };

export const PEOPLE = [ADA, KAI, MIRA, THEO];

export const MACHINE: StatusSetter = { kind: "machine", cause: null };

export const machineBecause = (cause: ConversationStatusCause): StatusSetter => ({
  kind: "machine",
  cause,
});

export const setBy = (author: ChatAuthor): StatusSetter => ({ kind: "person", author });

interface CitedOptions {
  readonly author: ChatAuthor;
  readonly snippet: string;
  readonly minutes: number;
}

export const cited = ({ author, snippet, minutes }: CitedOptions): CitedMessage => ({
  messageId: `message-${author.actorId}-${minutes}`,
  author,
  snippet,
  at: minutesAgo(minutes),
});

interface StatusOptions {
  readonly phase: ConversationPhase;
  readonly engaged?: boolean;
  readonly why?: CitedMessage | null;
  readonly setter?: StatusSetter;
  readonly label?: string | null;
  readonly icon?: CircleStatusIcon | null;
  readonly waitingOn?: ReadonlyArray<ChatAuthor>;
  readonly waitingOnRoom?: boolean;
  readonly minutes?: number;
}

export const status = (options: StatusOptions): StatusChip => ({
  phase: options.phase,
  engaged: options.engaged ?? true,
  circleStatusId: options.label ? `status-${options.phase}-custom` : null,
  label: options.label ?? null,
  icon: options.icon ?? null,
  waitingOn: options.waitingOn ?? [],
  waitingOnRoom: options.waitingOnRoom ?? false,
  setBy: options.setter ?? MACHINE,
  why: options.why ?? null,
  changedAt: minutesAgo(options.minutes ?? 12),
});

interface LabelOptions {
  readonly id: string;
  readonly title: string;
  readonly status: StatusChip;
  readonly titleSource?: "machine" | "person";
}

export const conversation = (options: LabelOptions): ConversationLabel => ({
  conversationId: options.id,
  title: options.title,
  titleSource: options.titleSource ?? "machine",
  status: options.status,
  href: `#conversation-${options.id}`,
});

export const TYPING_WHY = cited({
  author: MIRA,
  snippet:
    "@Kai can you check if the socket reconnect drops the typing events? only happens after my laptop sleeps, then it's stuck on 'Ada is typing' forever",
  minutes: 14,
});

export const STATUSES: Record<ConversationPhase, StatusChip> = {
  discussing: status({
    phase: "discussing",
    why: cited({
      author: THEO,
      snippet: "anyone used instatus? betteruptime wants $$$ for a custom domain",
      minutes: 40,
    }),
  }),
  waiting: status({ phase: "waiting", waitingOn: [KAI], why: TYPING_WHY, minutes: 14 }),
  agreed: status({
    phase: "agreed",
    why: cited({
      author: ADA,
      snippet: "ok fine, kill the toggle. annual only comes up on sales calls anyway",
      minutes: 95,
    }),
    minutes: 95,
  }),
  decided: status({
    phase: "decided",
    why: cited({
      author: ADA,
      snippet: "Decision: one senior product designer in Q4, contractor until the offer is signed",
      minutes: 60 * 26,
    }),
    minutes: 60 * 26,
  }),
  doing: status({
    phase: "doing",
    why: cited({
      author: KAI,
      snippet: "on it, branch is up. need to rip out the old retry first",
      minutes: 180,
    }),
    minutes: 180,
  }),
  done: status({
    phase: "done",
    why: cited({
      author: KAI,
      snippet: "fixed, it was the webhook retry firing twice. deployed",
      minutes: 60 * 5,
    }),
    minutes: 60 * 5,
  }),
  quiet: status({ phase: "quiet", minutes: 60 * 24 * 23 }),
};

export const PHASE_TITLES: Record<ConversationPhase, string> = {
  discussing: "Status page vendor",
  waiting: "Typing indicators acting weird",
  agreed: "Drop the annual toggle on pricing",
  decided: "Second designer in Q4",
  doing: "Onboarding checklist rewrite",
  done: "Welcome email sends twice",
  quiet: "Lisbon offsite",
};

export const LABELS: Record<ConversationPhase, ConversationLabel> = {
  discussing: conversation({
    id: "status-page",
    title: PHASE_TITLES.discussing,
    status: STATUSES.discussing,
  }),
  waiting: conversation({ id: "typing", title: PHASE_TITLES.waiting, status: STATUSES.waiting }),
  agreed: conversation({ id: "pricing", title: PHASE_TITLES.agreed, status: STATUSES.agreed }),
  decided: conversation({ id: "designer", title: PHASE_TITLES.decided, status: STATUSES.decided }),
  doing: conversation({ id: "onboarding", title: PHASE_TITLES.doing, status: STATUSES.doing }),
  done: conversation({ id: "welcome-email", title: PHASE_TITLES.done, status: STATUSES.done }),
  quiet: conversation({ id: "offsite", title: PHASE_TITLES.quiet, status: STATUSES.quiet }),
};

export const WAITING_ON_YOU = status({
  phase: "waiting",
  waitingOn: [THEO],
  why: cited({
    author: ADA,
    snippet: "@Theo can you send Hexclave the SSO doc before Thursday? they asked twice",
    minutes: 8,
  }),
  minutes: 8,
});

export const WAITING_FOR_ANSWER = status({
  phase: "waiting",
  waitingOnRoom: true,
  setter: machineBecause("rules"),
  why: cited({
    author: MIRA,
    snippet: "anyone know why X still shows last week's link preview image?",
    minutes: 6,
  }),
  minutes: 6,
});

export const HAND_SET_WAITING = status({
  phase: "waiting",
  setter: setBy(MIRA),
  minutes: 25,
});

export const WAITING_ON_GROUP = status({
  phase: "waiting",
  waitingOn: [KAI, MIRA, ADA],
  why: cited({
    author: THEO,
    snippet: "need a yes from Kai, Mira and Ada on the Discord bot permissions before I flip it",
    minutes: 30,
  }),
  minutes: 30,
});

export const PERSON_SET = status({
  phase: "doing",
  label: "In review",
  setter: setBy(MIRA),
  why: cited({
    author: MIRA,
    snippet: "moving this to review, PR is up for the SAML callback",
    minutes: 22,
  }),
  minutes: 22,
});

export const LONG_CUSTOM = status({
  phase: "waiting",
  label: "Waiting on legal review from Northwind's procurement team",
  why: cited({
    author: ADA,
    snippet:
      "Northwind says procurement needs their legal team to read the DPA first, could be weeks",
    minutes: 60 * 3,
  }),
  minutes: 60 * 3,
});

export const SET_BY_YOU = status({
  phase: "done",
  setter: setBy(THEO),
  why: null,
  minutes: 3,
});

export const HEXCLAVE_SSO = conversation({
  id: "hexclave-sso",
  title: "SSO doc for Hexclave",
  status: WAITING_ON_YOU,
});

export const LONG_TITLE = conversation({
  id: "desktop-workspace",
  title:
    "Desktop app forgets which workspace you were in after an update and drops you into the wrong circle",
  status: STATUSES.waiting,
});

export const NOT_ENGAGED = conversation({
  id: "testflight",
  title: "TestFlight build 214 is up",
  status: status({ phase: "discussing", engaged: false, minutes: 3 }),
});

export const PERSON_TITLE = conversation({
  id: "saml",
  title: "SAML for the Hexclave pilot",
  titleSource: "person",
  status: PERSON_SET,
});

export const LONG_STATUS_LABEL = conversation({
  id: "northwind",
  title: "Northwind contract",
  status: LONG_CUSTOM,
});

export const SMART_LINES = {
  waiting:
    "Kai's checking whether the socket reconnect drops typing events; Mira has a repro after sleep.",
  agreed: "Ada and Theo agreed to drop the annual toggle. Annual stays a sales call option.",
  doing: "Kai is rewriting the checklist on a branch; the old retry logic goes first.",
  long: "Northwind's procurement wants their legal team to read the DPA before signing, which Ada thinks could take weeks, so Theo is drafting a shorter security summary to unblock the pilot in the meantime.",
};

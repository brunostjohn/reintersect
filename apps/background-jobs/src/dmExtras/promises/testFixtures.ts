import type { ChatMessage, People, PromiseSource } from "@reintersect/chat-structuring/contract";
import type { OpenPromise, PromiseAnswer, PromisePromptInput, PromiseTarget } from "./prompt.ts";

export const ANA = "mem_ana";

export const KAI = "mem_kai";

export const LEE = "mem_lee";

interface LineOptions {
  readonly id: string;
  readonly authorId: string;
  readonly text: string;
  readonly minute: number;
}

export const line = ({ id, authorId, text, minute }: LineOptions): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(Date.UTC(2026, 9, 12, 9, minute)).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

export const ASK = line({ id: "m1", authorId: ANA, text: "Can you send the contract?", minute: 0 });

export const PROMISE = line({
  id: "m2",
  authorId: KAI,
  text: "I'll send the contract by Friday",
  minute: 1,
});

export const CHANGE = line({
  id: "m3",
  authorId: KAI,
  text: "actually I can't do Friday, Monday instead",
  minute: 2,
});

export const RELEASE = line({
  id: "m4",
  authorId: ANA,
  text: "no need any more, found it",
  minute: 3,
});

export const STORED: OpenPromise = {
  alias: "P1",
  ownerId: KAI,
  counterpartIds: [ANA],
  text: "Send the contract to Ana",
  dueAt: "2026-10-16T16:00:00.000Z",
  saidAt: "2026-10-12T08:00:00.000Z",
};

export const PAIR_PEOPLE: People = { [ANA]: "Ana", [KAI]: "Kai" };

export const CIRCLE_PEOPLE: People = { ...PAIR_PEOPLE, [LEE]: "Lee" };

interface InputOptions {
  readonly targets: ReadonlyArray<PromiseTarget>;
  readonly openPromises?: ReadonlyArray<OpenPromise>;
  readonly source?: PromiseSource;
  readonly people?: People;
}

export const promptInput = ({
  targets,
  openPromises = [],
  source = "dm",
  people = PAIR_PEOPLE,
}: InputOptions): PromisePromptInput => ({
  source,
  at: "2026-10-12T09:05:00.000Z",
  people,
  timeZones: { [KAI]: "Europe/Dublin" },
  targets,
  openPromises,
});

interface TargetScope {
  readonly canChange?: ReadonlyArray<string>;
  readonly canRelease?: ReadonlyArray<string>;
}

export const target = (
  message: ChatMessage,
  { canChange = [], canRelease = [] }: TargetScope = {},
): PromiseTarget => ({ message, context: [], canChange, canRelease });

type Entry = PromiseAnswer["promises"][number];

type Withdrawal = PromiseAnswer["withdrawals"][number];

export const entry = (overrides: Partial<Entry> = {}): Entry => ({
  key: "N1",
  messageId: PROMISE.id,
  ownerId: KAI,
  counterpartIds: [ANA],
  text: "Send the contract to Ana",
  due: { date: "2026-10-16", time: null },
  confidence: 0.9,
  replaces: null,
  ...overrides,
});

export const redated = (overrides: Partial<Entry> = {}): Entry =>
  entry({
    key: "N2",
    messageId: CHANGE.id,
    due: { date: "2026-10-19", time: null },
    replaces: "N1",
    ...overrides,
  });

export const withdrawal = (overrides: Partial<Withdrawal> = {}): Withdrawal => ({
  messageId: CHANGE.id,
  promise: "N1",
  confidence: 0.9,
  ...overrides,
});

export const answer = (
  promises: ReadonlyArray<Entry>,
  withdrawals: ReadonlyArray<Withdrawal> = [],
): PromiseAnswer => ({ promises, withdrawals });

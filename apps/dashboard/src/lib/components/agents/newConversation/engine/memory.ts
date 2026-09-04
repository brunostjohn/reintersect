import { Array, Duration, Option, Record, Schema } from "effect";

export const StarterMemorySchema = Schema.Struct({
  version: Schema.Literal(1),
  dealtOn: Schema.String,
  dealtKeys: Schema.Array(Schema.String),
  previousDayKeys: Schema.Array(Schema.String),
  shuffleCount: Schema.Number,
  impressions: Schema.Record({
    key: Schema.String,
    value: Schema.Struct({ shown: Schema.Number, lastShownOn: Schema.String }),
  }),
  retiredUntil: Schema.Record({ key: Schema.String, value: Schema.Number }),
  dismissedStarters: Schema.Record({ key: Schema.String, value: Schema.Number }),
  dismissedConversations: Schema.Record({
    key: Schema.String,
    value: Schema.Struct({ at: Schema.Number, lastMessageAt: Schema.Number }),
  }),
});

export type StarterMemory = typeof StarterMemorySchema.Type;

export const EMPTY_STARTER_MEMORY: StarterMemory = {
  version: 1,
  dealtOn: "",
  dealtKeys: [],
  previousDayKeys: [],
  shuffleCount: 0,
  impressions: {},
  retiredUntil: {},
  dismissedStarters: {},
  dismissedConversations: {},
};

export const STARTER_IMPRESSION_RETIRE_THRESHOLD = 3;
export const STARTER_RETIREMENT = Duration.days(14);
export const CONVERSATION_DISMISSAL_TTL = Duration.days(14);

interface RecordDealOptions {
  readonly memory: StarterMemory;
  readonly keys: ReadonlyArray<string>;
  readonly today: string;
}

interface RecordImpressionsOptions {
  readonly memory: StarterMemory;
  readonly keys: ReadonlyArray<string>;
  readonly today: string;
  readonly now: number;
}

interface StarterImpressionOptions {
  readonly memory: StarterMemory;
  readonly key: string;
  readonly today: string;
  readonly now: number;
}

interface DismissStarterOptions {
  readonly memory: StarterMemory;
  readonly key: string;
  readonly now: number;
}

interface DismissConversationOptions {
  readonly memory: StarterMemory;
  readonly conversationId: string;
  readonly lastMessageAt: number;
  readonly now: number;
}

interface StarterRetiredOptions {
  readonly memory: StarterMemory;
  readonly key: string;
  readonly now: number;
}

interface ConversationDismissedOptions {
  readonly memory: StarterMemory;
  readonly conversationId: string;
  readonly lastMessageAt: number;
}

export const rollDay = (memory: StarterMemory, today: string): StarterMemory =>
  memory.dealtOn === today
    ? memory
    : {
        ...memory,
        previousDayKeys: memory.dealtKeys,
        dealtKeys: [],
        shuffleCount: 0,
        dealtOn: today,
      };

export const recordDeal = ({ memory, keys, today }: RecordDealOptions): StarterMemory => ({
  ...memory,
  dealtKeys: keys,
  dealtOn: today,
});

const recordImpression = ({ memory, key, today, now }: StarterImpressionOptions): StarterMemory => {
  const previous = Option.fromNullable(memory.impressions[key]);
  if (Option.exists(previous, (impression) => impression.lastShownOn === today)) return memory;

  const shown = Option.match(previous, {
    onNone: () => 1,
    onSome: (impression) => impression.shown + 1,
  });
  if (shown < STARTER_IMPRESSION_RETIRE_THRESHOLD) {
    return {
      ...memory,
      impressions: { ...memory.impressions, [key]: { shown, lastShownOn: today } },
    };
  }

  return {
    ...memory,
    impressions: { ...memory.impressions, [key]: { shown: 0, lastShownOn: today } },
    retiredUntil: { ...memory.retiredUntil, [key]: now + Duration.toMillis(STARTER_RETIREMENT) },
  };
};

export const recordImpressions = ({ memory, keys, today, now }: RecordImpressionsOptions) =>
  Array.reduce(keys, memory, (current, key) =>
    recordImpression({ memory: current, key, today, now }),
  );

export const recordClick = (memory: StarterMemory, key: string): StarterMemory => ({
  ...memory,
  impressions: Record.remove(memory.impressions, key),
});

export const dismissStarter = ({ memory, key, now }: DismissStarterOptions): StarterMemory => ({
  ...memory,
  dismissedStarters: { ...memory.dismissedStarters, [key]: now },
});

export const dismissConversation = ({
  memory,
  conversationId,
  lastMessageAt,
  now,
}: DismissConversationOptions): StarterMemory => ({
  ...memory,
  dismissedConversations: {
    ...memory.dismissedConversations,
    [conversationId]: { at: now, lastMessageAt },
  },
});

export const isStarterRetired = ({ memory, key, now }: StarterRetiredOptions) =>
  Option.exists(Option.fromNullable(memory.retiredUntil[key]), (until) => until > now);

export const isStarterDismissed = (memory: StarterMemory, key: string) =>
  Record.has(memory.dismissedStarters, key);

export const isConversationDismissed = ({
  memory,
  conversationId,
  lastMessageAt,
}: ConversationDismissedOptions) =>
  Option.exists(
    Option.fromNullable(memory.dismissedConversations[conversationId]),
    (dismissal) => dismissal.lastMessageAt === lastMessageAt,
  );

export const pruneExpired = (memory: StarterMemory, now: number): StarterMemory => ({
  ...memory,
  retiredUntil: Record.filter(memory.retiredUntil, (until) => until > now),
  dismissedConversations: Record.filter(
    memory.dismissedConversations,
    (dismissal) => now - dismissal.at < Duration.toMillis(CONVERSATION_DISMISSAL_TTL),
  ),
});

export const bumpShuffle = (memory: StarterMemory): StarterMemory => ({
  ...memory,
  shuffleCount: memory.shuffleCount + 1,
});

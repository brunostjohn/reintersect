export interface ChatArchiveReaction {
  readonly name: string;
  readonly unicode: string | null;
  readonly count: number;
  readonly sourceUserIds: ReadonlyArray<string>;
}

export type ChatArchiveReactionsPayload = ReadonlyArray<ChatArchiveReaction>;

export type SlackEmojiManifestPayload = Record<string, string>;

export interface SlackDetectedIntegration {
  readonly slug: string;
  readonly name: string;
  readonly source: "bot" | "log";
}

export type SlackDetectedIntegrationsPayload = ReadonlyArray<SlackDetectedIntegration>;

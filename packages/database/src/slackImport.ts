export interface SlackArchiveReaction {
  readonly name: string;
  readonly unicode: string | null;
  readonly count: number;
  readonly slackUserIds: ReadonlyArray<string>;
}

export type SlackArchiveReactionsPayload = ReadonlyArray<SlackArchiveReaction>;

export type SlackEmojiManifestPayload = Record<string, string>;

export interface SlackDetectedIntegration {
  readonly slug: string;
  readonly name: string;
  readonly source: "bot" | "log";
}

export type SlackDetectedIntegrationsPayload = ReadonlyArray<SlackDetectedIntegration>;

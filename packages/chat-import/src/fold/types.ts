export interface FoldBotMessage {
  readonly sourceMessageId: string;
  readonly createdAtMs: number;
  readonly botName: string;
  readonly text: string;
}

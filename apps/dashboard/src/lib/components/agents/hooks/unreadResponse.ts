export interface ResponseReadOptions {
  readonly lastReadAt: number;
  readonly markedUnreadAt: number | null;
  readonly lastRespondedAt: number;
}

export interface UnreadResponseOptions extends ResponseReadOptions {
  readonly isStreaming: boolean;
}

export const isResponseRead = ({
  lastReadAt,
  markedUnreadAt,
  lastRespondedAt,
}: ResponseReadOptions) => markedUnreadAt === null && lastRespondedAt <= lastReadAt;

export const hasUnreadResponse = (options: UnreadResponseOptions) =>
  !(options.isStreaming || isResponseRead(options));

export interface ThreadParentIds {
  readonly sourceMessageId: string;
  readonly sourceThreadId: string | null;
}

export const threadIdOf = ({ sourceMessageId, sourceThreadId }: ThreadParentIds) =>
  sourceThreadId ?? sourceMessageId;

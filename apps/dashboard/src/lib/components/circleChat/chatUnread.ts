export interface ChatWatermarks {
  readonly latestStreamEntryId: string | null | undefined;
  readonly chatReadEntryId: string | null | undefined;
}

export const hasUnreadChat = ({ latestStreamEntryId, chatReadEntryId }: ChatWatermarks) =>
  latestStreamEntryId != null && chatReadEntryId != null && latestStreamEntryId > chatReadEntryId;

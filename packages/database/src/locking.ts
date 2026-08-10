export const conversationPairLockMemberId = (fromMemberId: string, toMemberId: string) =>
  fromMemberId < toMemberId ? fromMemberId : toMemberId;

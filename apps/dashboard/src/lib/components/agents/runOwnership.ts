export interface RunOwnershipOptions {
  conversationOwnerId: string | undefined;
  generationRequestedById: string | null;
  myMemberId: string;
}

export const isRunTriggeredByMe = ({
  conversationOwnerId,
  generationRequestedById,
  myMemberId,
}: RunOwnershipOptions) =>
  generationRequestedById === null
    ? conversationOwnerId === myMemberId
    : generationRequestedById === myMemberId;

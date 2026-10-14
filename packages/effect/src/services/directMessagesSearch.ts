export interface DirectMessagesAccess {
  readonly memberId: string;
  readonly orgId: string;
}

export const directMessagesAccessFilter = ({ memberId, orgId }: DirectMessagesAccess) =>
  `orgId = ${JSON.stringify(orgId)} AND participantMemberIds = ${JSON.stringify(memberId)}`;

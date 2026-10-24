import { Context } from "effect";

export class CurrentUser extends Context.Tag("CurrentUser")<
  CurrentUser,
  {
    userId: string;
    memberId: string;
    orgId: string;
    readonly grantCircleId?: string;
  }
>() {}

export interface CurrentUserSubject {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
  readonly grantCircleId?: string;
}

export const currentUserSubject = ({
  memberId,
  orgId,
  userId,
  grantCircleId,
}: Context.Tag.Service<typeof CurrentUser>): CurrentUserSubject =>
  grantCircleId === undefined
    ? { memberId, orgId, userId }
    : { memberId, orgId, userId, grantCircleId };

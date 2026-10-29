import { Context } from "effect";

export class CurrentUser extends Context.Tag("CurrentUser")<
  CurrentUser,
  {
    userId: string;
    memberId: string;
    orgId: string;
    readonly grantCircleId?: string;
    readonly grantCircleIds?: ReadonlyArray<string>;
  }
>() {}

export interface CurrentUserSubject {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
  readonly grantCircleId?: string;
  readonly grantCircleIds?: ReadonlyArray<string>;
}

export const currentUserSubject = ({
  memberId,
  orgId,
  userId,
  grantCircleId,
  grantCircleIds,
}: Context.Tag.Service<typeof CurrentUser>): CurrentUserSubject => ({
  memberId,
  orgId,
  userId,
  ...(grantCircleId === undefined ? {} : { grantCircleId }),
  ...(grantCircleIds === undefined ? {} : { grantCircleIds }),
});

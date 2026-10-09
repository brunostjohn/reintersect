import type { PassportMemberProfile, PassportSubject } from "./types";
import { PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap } from "effect";
import { passportAvatar } from "./people";

interface PassportMembersOptions {
  readonly subject: PassportSubject;
  readonly memberIds: ReadonlyArray<string>;
}

export const passportMembers = Effect.fn("passport.members")(function* ({
  subject,
  memberIds,
}: PassportMembersOptions) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { id: { in: [...memberIds] }, organizationId: subject.orgId, deactivated: false },
    select: {
      id: true,
      user: {
        select: {
          name: true,
          firstName: true,
          lastName: true,
          image: true,
          imageTransformedAt: true,
        },
      },
    },
  });

  return HashMap.fromIterable(
    Array.map(members, ({ id, user }) => {
      const profile = {
        name: userDisplayName(user),
        avatar: passportAvatar(user),
      } satisfies PassportMemberProfile;

      return [id, profile] as const;
    }),
  );
});

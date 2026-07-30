import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { orgQueries } from "#queries/orgs";

interface OrgMembersContext {
  memberId: string;
  orgId: string;
  userId: string;
}

const queryOrgMembers = (ctx: OrgMembersContext) =>
  runZQL(orgQueries.orgMembers.fn({ args: {}, ctx }));

describe("orgs.orgMembers", () => {
  it.effect(
    "allows active workspace members and rejects invalid requester contexts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fabiaCtx = {
          memberId: FABIA_MEMBER_ID,
          orgId: REINTERSECT_ORG_ID,
          userId: FABIA_USER_ID,
        };

        const members = yield* queryOrgMembers(fabiaCtx);
        const mismatchedIdentity = yield* queryOrgMembers({
          ...fabiaCtx,
          userId: BRUNO_USER_ID,
        });
        const wrongWorkspace = yield* queryOrgMembers({
          ...fabiaCtx,
          orgId: "wrong-workspace-id",
        });

        expect(members.some(({ id }) => id === AUSTIN_MEMBER_ID)).toBe(true);
        expect(mismatchedIdentity).toHaveLength(0);
        expect(wrongWorkspace).toHaveLength(0);

        yield* db.member.update({
          where: { id: FABIA_MEMBER_ID },
          data: { deactivated: true },
        });

        const deactivatedRequester = yield* queryOrgMembers(fabiaCtx);

        expect(deactivatedRequester).toHaveLength(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

import type { MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { pairMemoryScope, scopeKey } from "#schema/index";
import { memoryScopeFilter } from "#search/filters";
import { MemoryRepositoryAccessAllowAll } from "./repositoryAccess";
import { allowedScopesForMember } from "./scopes";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const pairKey = scopeKey(
  pairMemoryScope({
    organizationId: REINTERSECT_ORG_ID,
    memberIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
  }),
);

describe("pair scope stays out of member-wide reads", () => {
  it.effect(
    "never grants a pair scope, so search filters never name a pair key",
    () =>
      Effect.gen(function* () {
        const scopes = yield* allowedScopesForMember({ subject: BRUNO });

        expect(Array.some(scopes, ({ kind }) => kind === "pair")).toBe(false);
        expect(memoryScopeFilter(scopes)).not.toContain(pairKey);
        expect(memoryScopeFilter(scopes)).not.toContain("pair:");
      }).pipe(
        Effect.provide(
          Layer.merge(createAllDbsLayer({ seed: true }), MemoryRepositoryAccessAllowAll),
        ),
      ),
    { timeout: 30_000 },
  );
});

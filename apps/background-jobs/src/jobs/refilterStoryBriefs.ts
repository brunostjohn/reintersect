import { Effect } from "effect";
import { RefilterStoryBriefsDefinition } from "#jobDefinitions/refilterStoryBriefs";
import { implementJob } from "#lib/jobs/index";
import { keepMemberBriefsReadable } from "#stories/brief/kept";

export const RefilterStoryBriefs = implementJob(RefilterStoryBriefsDefinition, {
  run: keepMemberBriefsReadable,
  onFinalFailure: ({ organizationId, memberId }, cause) =>
    Effect.logError("Couldn't drop story brief sentences a member can no longer read", {
      organizationId,
      memberId,
      cause,
    }),
});

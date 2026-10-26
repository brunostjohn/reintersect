import type { ActivityReasonEntry, ActivitySubjectRef } from "@reintersect/effect/schema";
import { isLegacyRequestEntry, legacyOpenRequest } from "@reintersect/effect/schema";
import { Array } from "effect";

interface MigratedActivityFieldsOptions {
  readonly subject: ActivitySubjectRef;
  readonly reasons: ReadonlyArray<ActivityReasonEntry>;
  readonly unread?: boolean;
}

export const migratedActivityFields = ({
  subject,
  reasons,
  unread = true,
}: MigratedActivityFieldsOptions) => {
  const openRequests = Array.map(Array.filter(reasons, isLegacyRequestEntry), (entry) =>
    legacyOpenRequest(subject, entry),
  );

  return { unread, openRequests, hasOpenRequest: openRequests.length > 0 };
};

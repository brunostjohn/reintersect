import type { ActivityControl, ActivityRow } from "@reintersect/effect/schema";
import { AUSTIN_MEMBER_ID } from "@reintersect/database";
import { activitySubjectKey, applyActivityControl } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option } from "effect";
import {
  selectActivityRequestRecords,
  writeActivityRequestRecords,
} from "#activity/requestRecords";
import { selectActivityRowsForUpdate } from "#activity/rows";
import { updateActivityRowsWhere } from "#activity/updateRows";

interface SeedControlOptions {
  readonly subject: ActivityRow["subject"];
  readonly control: ActivityControl;
  readonly when: (row: ActivityRow) => boolean;
}

export const applySeedControl = Effect.fn("seed.activity.control")(function* ({
  subject,
  control,
  when,
}: SeedControlOptions) {
  const now = yield* Clock.currentTimeMillis;
  const ref = {
    memberId: AUSTIN_MEMBER_ID,
    subjectKey: activitySubjectKey(subject.kind, subject.id),
  };
  const [stored] = yield* selectActivityRowsForUpdate([ref]);

  if (stored === undefined || !when(stored.row)) return;

  const records = yield* selectActivityRequestRecords(
    Array.map(stored.row.openRequests, ({ identity }) => ({
      memberId: AUSTIN_MEMBER_ID,
      requestIdentity: identity,
    })),
  );
  const transition = applyActivityControl({ control, row: stored.row, records, now });

  yield* updateActivityRowsWhere({
    lock: [ref],
    select: selectActivityRowsForUpdate([ref]),
    update: (row) => Option.getOrElse(transition.row, () => row),
  });
  yield* writeActivityRequestRecords(Array.fromIterable(transition.records));
});

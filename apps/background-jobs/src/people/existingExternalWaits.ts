import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet } from "effect";

export interface ExternalWaitKey {
  readonly personId: string;
  readonly sourceRef: string;
}

const waitKey = ({ personId, sourceRef }: ExternalWaitKey) => `${personId}\u0000${sourceRef}`;

export const withoutExistingExternalWaits = <Row extends ExternalWaitKey>(
  rows: ReadonlyArray<Row>,
) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(rows)) return Array.empty<Row>();

    const existing = yield* db.conversationExternalWait.findMany({
      where: { sourceRef: { in: Array.dedupe(Array.map(rows, ({ sourceRef }) => sourceRef)) } },
      select: { personId: true, sourceRef: true },
    });
    const taken = HashSet.fromIterable(Array.map(existing, waitKey));

    return Array.filter(rows, (row) => !HashSet.has(taken, waitKey(row)));
  }).pipe(Effect.withSpan("people.withoutExistingExternalWaits"));

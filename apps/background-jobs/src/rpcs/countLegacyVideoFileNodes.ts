import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Order, pipe, Schema } from "effect";
import { makeRpc } from "#retoolRpc/make";
import { OPERATOR_NOTE_FIELDS } from "#rpcs/operatorNote";
import { CONVERTIBLE_LOCATIONS } from "#videos/fileNodeDocuments";
import { legacyVideoUploadsWhere } from "#videos/legacyVideoUploads";

const TOP_ORGANIZATIONS = 50;

const CountLegacyVideoFileNodesPayload = Schema.Struct(OPERATOR_NOTE_FIELDS);

const EMPTY_BY_LOCATION = { Post: 0, PostDraft: 0, Comment: 0, Message: 0 };

const isConvertibleLocation = Schema.is(Schema.Literal(...CONVERTIBLE_LOCATIONS));

const byCountDescending = Order.mapInput(
  Order.reverse(Order.number),
  ({ count }: { readonly count: number }) => count,
);

export const CountLegacyVideoFileNodesRpc = makeRpc({
  name: "CountLegacyVideoFileNodes",
  payload: CountLegacyVideoFileNodesPayload.pipe(Schema.asSchema),
  run: Effect.fn("countLegacyVideoFileNodes")(function* ({ note }) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ note: note ?? "" });

    const groups = yield* db.fileUpload.groupBy({
      by: ["uploadLocation", "memberId"],
      where: legacyVideoUploadsWhere(undefined),
      _count: { _all: true },
    });
    const members = yield* db.member.findMany({
      where: { id: { in: Array.dedupe(Array.map(groups, ({ memberId }) => memberId)) } },
      select: { id: true, organizationId: true },
    });
    const organizationOf = HashMap.fromIterable(
      Array.map(members, ({ id, organizationId }) => [id, organizationId] as const),
    );

    const byLocation = Array.reduce(groups, EMPTY_BY_LOCATION, (totals, group) =>
      pipe(
        Option.liftPredicate(group.uploadLocation, isConvertibleLocation),
        Option.match({
          onNone: () => totals,
          onSome: (location) => ({ ...totals, [location]: totals[location] + group._count._all }),
        }),
      ),
    );
    const organizationCounts = Array.reduce(
      groups,
      HashMap.empty<string, number>(),
      (counts, group) =>
        Option.match(HashMap.get(organizationOf, group.memberId), {
          onNone: () => counts,
          onSome: (organizationId) =>
            HashMap.modifyAt(counts, organizationId, (count) =>
              Option.some(Option.getOrElse(count, () => 0) + group._count._all),
            ),
        }),
    );
    const byOrganization = pipe(
      Array.fromIterable(organizationCounts),
      Array.map(([organizationId, count]) => ({ organizationId, count })),
      Array.sort(byCountDescending),
      Array.take(TOP_ORGANIZATIONS),
    );

    return {
      total: Array.reduce(groups, 0, (total, group) => total + group._count._all),
      byLocation,
      organizations: HashMap.size(organizationCounts),
      byOrganization,
    };
  }),
});

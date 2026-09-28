import { PrismaService } from "@reintersect/database";
import { SlackImportDisabledError, SlackImportNotFoundError } from "@reintersect/effect/errors";
import { slackImportEnabled } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";

export const requireSlackImportAccess = Effect.gen(function* () {
  const paid = yield* CurrentPaid;

  if (paid.member.role !== "owner" && paid.member.role !== "admin") {
    return yield* new UnauthorizedError({
      message: "Only workspace admins and owners can import from Slack",
    });
  }

  const enabled = yield* slackImportEnabled({ organizationId: paid.org.id, userId: paid.user.id });

  if (!enabled) return yield* new SlackImportDisabledError();

  return paid;
});

export const loadImportForAdmin = Effect.fn("slackImport.loadImportForAdmin")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const paid = yield* requireSlackImportAccess;

  const row = yield* db.slackImport
    .findFirst({ where: { id: importId, organizationId: paid.org.id } })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the Slack import" })));

  return yield* Option.match(Option.fromNullable(row), {
    onNone: () => Effect.fail(new SlackImportNotFoundError()),
    onSome: (slackImport) => Effect.succeed({ paid, slackImport }),
  });
});

import type { ChatImportProvider, ChatImportSource } from "@reintersect/database/generatedClient";
import type { Paid } from "#middleware/paid/definition";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { CHAT_IMPORT_DEFAULT_WINDOW_DAYS, planImportWindow } from "./window";

export const sameOriginReturnTo = (returnTo: string | null | undefined) =>
  Option.fromNullable(returnTo).pipe(
    Option.flatMap((candidate) => Option.liftThrowable(() => new URL(candidate, appUrl))()),
    Option.filter((resolved) => resolved.origin === new URL(appUrl).origin),
    Option.map((resolved) => resolved.toString()),
  );

export interface EnsureActiveImportOptions {
  readonly paid: Paid;
  readonly provider: ChatImportProvider;
  readonly source: ChatImportSource;
}

export const ensureActiveImport = Effect.fn("chatImport.ensureActive")(function* ({
  paid,
  provider,
  source,
}: EnsureActiveImportOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const findActive = db.chatImport
    .findUnique({ where: { activeOrganizationId: paid.org.id } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to load the import" })),
    );

  const existing = yield* findActive;

  if (Option.isSome(existing)) return existing.value;

  const windowDays = yield* planImportWindow({
    organizationId: paid.org.id,
    days: CHAT_IMPORT_DEFAULT_WINDOW_DAYS,
  });
  const created = yield* db.chatImport
    .create({
      data: {
        organizationId: paid.org.id,
        activeOrganizationId: paid.org.id,
        createdByMemberId: paid.member.id,
        provider,
        source,
        windowDays,
        wizardStep: "connect",
        snapshotStatus: "idle",
      },
    })
    .pipe(
      Effect.asSome,
      Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeedNone),
      Effect.mapError(() => new DbError({ message: "Failed to start the import" })),
    );

  if (Option.isNone(created)) {
    return yield* findActive.pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(new DbError({ message: "Failed to start the import" })),
          onSome: Effect.succeed,
        }),
      ),
    );
  }

  yield* analytics
    .sessionFromAuth(paid)
    .capture("import_started", { import_id: created.value.id, provider, source });

  return created.value;
});

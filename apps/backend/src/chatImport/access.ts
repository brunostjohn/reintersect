import type { ChatImportProvider } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { ChatImportDisabledError, ChatImportNotFoundError } from "@reintersect/effect/errors";
import { chatImportEnabled, PosthogService } from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";
import { DbError, UnauthorizedError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";

export const DISCORD_IMPORT_FLAG = "discord-import";

interface ImportFlagOptions {
  readonly organizationId: string;
  readonly userId: string;
}

const discordImportEnabled = Effect.fn("chatImport.discord.flag")(function* ({
  organizationId,
  userId,
}: ImportFlagOptions) {
  return yield* Effect.if(dev, {
    onTrue: () => Effect.succeed(true),
    onFalse: () =>
      Effect.gen(function* () {
        const posthog = yield* PosthogService;

        return yield* posthog.isFeatureEnabled(DISCORD_IMPORT_FLAG, {
          distinctId: userId,
          groups: { organization: organizationId },
        });
      }).pipe(
        Effect.catchTag("PosthogError", (error) =>
          Effect.logWarning("Could not evaluate the Discord import flag", error).pipe(
            Effect.as(false),
          ),
        ),
      ),
  });
});

interface ProviderImportEnabledOptions extends ImportFlagOptions {
  readonly provider: ChatImportProvider;
}

const providerImportEnabled = ({ provider, ...subject }: ProviderImportEnabledOptions) =>
  Match.value(provider).pipe(
    Match.when("slack", () => chatImportEnabled(subject)),
    Match.when("discord", () => discordImportEnabled(subject)),
    Match.exhaustive,
  );

const requireImportAdmin = Effect.gen(function* () {
  const paid = yield* CurrentPaid;

  if (paid.member.role !== "owner" && paid.member.role !== "admin") {
    return yield* new UnauthorizedError({
      message: "Only workspace admins and owners can import chat history",
    });
  }

  return paid;
});

export const requireImportAccess = Effect.fn("chatImport.requireAccess")(function* (
  provider: ChatImportProvider,
) {
  const paid = yield* requireImportAdmin;

  const enabled = yield* providerImportEnabled({
    provider,
    organizationId: paid.org.id,
    userId: paid.user.id,
  });

  if (!enabled) return yield* new ChatImportDisabledError();

  return paid;
});

export const requireChatImportAccess = requireImportAccess("slack");

export const loadImportForAdmin = Effect.fn("chatImport.loadImportForAdmin")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const paid = yield* requireImportAdmin;

  const row = yield* db.chatImport
    .findFirst({ where: { id: importId, organizationId: paid.org.id } })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the import" })));
  const chatImport = yield* Option.match(Option.fromNullable(row), {
    onNone: () => Effect.fail(new ChatImportNotFoundError()),
    onSome: Effect.succeed,
  });
  const enabled = yield* providerImportEnabled({
    provider: chatImport.provider,
    organizationId: paid.org.id,
    userId: paid.user.id,
  });

  if (!enabled) return yield* new ChatImportDisabledError();

  return { paid, chatImport };
});

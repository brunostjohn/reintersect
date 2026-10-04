import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";

export const workspaceLogoUrl = Effect.fn("connect.workspaceLogoUrl")(function* (
  logo: string | null,
) {
  const { getFile } = yield* S3Service;

  return yield* Option.match(Option.fromNullable(logo), {
    onNone: () => Effect.succeed(null),
    onSome: (key) =>
      getFile({ key }).pipe(
        Effect.catchTag("S3Error", (error) =>
          Effect.logWarning("Could not resolve the workspace logo", error).pipe(Effect.as(null)),
        ),
      ),
  });
});

export const loadWorkspaceIdentity = Effect.fn("connect.loadWorkspaceIdentity")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const organization = yield* db.organization
    .findUnique({ where: { id: organizationId }, select: { name: true, logo: true } })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the workspace" })),
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.dieMessage(`The caller's workspace ${organizationId} does not exist`),
      ),
    );

  const logoUrl = yield* workspaceLogoUrl(organization.logo);

  return { name: organization.name, logoUrl };
});

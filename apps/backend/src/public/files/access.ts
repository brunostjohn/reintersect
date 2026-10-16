import type { ReintersectApiPrincipal } from "@reintersect/api";
import type { FileRow } from "#public/types";
import { ReintersectApiFileNotFoundError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { Effect, Match, Option } from "effect";
import { internalError, reintersectApiErrorFields } from "#public/errors";

export const fileNotFound = (fileId: string) =>
  new ReintersectApiFileNotFoundError({
    ...reintersectApiErrorFields("The file does not exist or is not accessible.", [
      "path",
      "fileId",
    ]),
    fileId,
  });

export const canAccessFile = Effect.fn("reintersectApi.files.canAccess")(function* (
  file: FileRow,
  principal: ReintersectApiPrincipal,
) {
  const db = yield* PrismaService;

  return yield* Effect.if(file.member.organizationId === principal.workspaceId, {
    onFalse: () => Effect.succeed(false),
    onTrue: () =>
      Match.value(file.uploadLocation).pipe(
        Match.when(null, () =>
          Effect.succeed(file.locationId === null && file.memberId === principal.memberId),
        ),
        Match.when("Post", () =>
          Option.fromNullable(file.locationId).pipe(
            Option.match({
              onNone: () => Effect.succeed(false),
              onSome: (id) =>
                db.teamMessageBoardPost
                  .findFirst({
                    where: {
                      id,
                      team: {
                        orgId: principal.workspaceId,
                        teamMembers: {
                          some: { memberId: principal.memberId, disabled: false },
                        },
                      },
                    },
                    select: { id: true },
                  })
                  .pipe(Effect.map((row) => row !== null)),
            }),
          ),
        ),
        Match.when("Comment", () =>
          Option.fromNullable(file.locationId).pipe(
            Option.match({
              onNone: () => Effect.succeed(false),
              onSome: (id) =>
                db.teamMessageBoardPostComment
                  .findFirst({
                    where: {
                      id,
                      post: {
                        team: {
                          orgId: principal.workspaceId,
                          teamMembers: {
                            some: { memberId: principal.memberId, disabled: false },
                          },
                        },
                      },
                    },
                    select: { id: true },
                  })
                  .pipe(Effect.map((row) => row !== null)),
            }),
          ),
        ),
        Match.when("Message", () => Effect.succeed(false)),
        Match.when("PostDraft", () => Effect.succeed(false)),
        Match.when("ChatArchive", () => Effect.succeed(false)),
        Match.when("IntegrationBlock", () => Effect.succeed(false)),
        Match.when("IntegrationBlockMirror", () => Effect.succeed(false)),
        Match.exhaustive,
      ),
  }).pipe(
    Effect.catchTag("PrismaConnectionError", () =>
      Effect.fail(internalError("The file could not be authorized.")),
    ),
  );
});

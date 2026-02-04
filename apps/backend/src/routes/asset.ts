import { HttpApiBuilder, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { Effect, Option, Layer } from "effect";
import { Api } from "@/api";
import { PrismaService } from "@reintersect/database";
import { CurrentOrgAndMember } from "@/middleware";
import { DbError, MemberHasNoAccessToAssetError, S3Error, GetFileCause } from "@/errors";
import { S3Service } from "@/services";
import { OrgMiddlewareLive } from "@/middleware";

const memberHasAccessToAsset = Effect.fn("asset.memberHasAccessToAsset")(function* ({
  memberId,
  assetId,
}: {
  memberId: string;
  assetId: string;
}) {
  const db = yield* PrismaService;

  const result = yield* db.teamMember
    .findFirst({
      where: {
        memberId,
        team: {
          image: assetId,
        },
      },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(
        () => new DbError({ message: "Failed to check if member has access to asset" }),
      ),
    );

  if (Option.isNone(result)) {
    return yield* Effect.fail(
      new MemberHasNoAccessToAssetError({ message: "You do not have access to this asset" }),
    );
  }

  return yield* Effect.succeed(result.value);
});

export const AssetApiLive = HttpApiBuilder.group(Api, "Assets", (handlers) =>
  handlers.handle(
    "getAsset",
    Effect.fn("asset.getAsset")(function* ({ path: { type } }) {
      const { member } = yield* CurrentOrgAndMember;
      const { getFile } = yield* S3Service;
      const request = yield* HttpServerRequest.HttpServerRequest;

      const key = request.url.replace(`/asset/${type}/`, "");

      yield* memberHasAccessToAsset({ memberId: member.id, assetId: key });

      const file = yield* getFile({ key, cdn: "aphrodite" }).pipe(
        Effect.mapError(
          () => new S3Error({ cause: new GetFileCause({ message: "Failed to get file" }) }),
        ),
      );

      return HttpServerResponse.redirect(file);
    }),
  ),
).pipe(Layer.provide(OrgMiddlewareLive));

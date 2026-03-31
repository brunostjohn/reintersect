import { HttpApiBuilder, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { Drizzle } from "@reintersect/effect";
import { GetFileCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { Api } from "@/api";
import { DbError, MemberHasNoAccessToAssetError } from "@/errors";
import { CurrentOrgAndMember, OrgMiddlewareLive } from "@/middleware";

const memberHasAccessToAsset = Effect.fn("asset.memberHasAccessToAsset")(
  function* ({ memberId, assetId }: { memberId: string; assetId: string }) {
    const db = yield* Drizzle;

    const result = yield* db.query.TeamMember.findFirst({
      where: {
        memberId,
        team: {
          image: assetId,
        },
      },
    }).pipe(
      Effect.mapError(
        () => new DbError({ message: "Failed to check if member has access to asset" }),
      ),
      Effect.andThen(Option.fromNullable),
      Effect.mapError(
        () =>
          new MemberHasNoAccessToAssetError({ message: "You do not have access to this asset" }),
      ),
    );

    return result;
  },
  Effect.onError((e) =>
    Effect.logError("Failed to handle asset.memberHasAccessToAsset", { cause: e }),
  ),
);

export const AssetApiLive = HttpApiBuilder.group(Api, "Assets", (handlers) =>
  handlers.handle(
    "getAsset",
    Effect.fn("asset.getAsset")(
      function* ({ path: { type } }) {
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

        return HttpServerResponse.redirect(file, { status: 301 });
      },
      Effect.onError((e) => Effect.logError("Failed to handle asset.getAsset", { cause: e })),
    ),
  ),
).pipe(Layer.provide(OrgMiddlewareLive));

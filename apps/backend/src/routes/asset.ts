import { HttpApiBuilder, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { GetFileCause, NotFoundError, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { hasAccessToFile } from "@reintersect/effect/utils";
import { Duration, Effect, Layer, Option } from "effect";
import { Api } from "@/api";
import { DbError, MemberHasNoAccessToAssetError } from "@/errors";
import { CurrentOrgAndMember, OrgMiddlewareLive } from "@/middleware";

const ASSERT_SIGNED_URL_EXPIRY = Duration.days(7);
const ASSERT_CACHE_MAX_AGE = Duration.subtract(ASSERT_SIGNED_URL_EXPIRY, Duration.hours(1));

const memberHasAccessToAsset = Effect.fn("asset.memberHasAccessToAsset")(
  function* (memberId: string, assetId: string) {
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
        Effect.mapError((e) => new DbError({ message: e.message })),
        Effect.andThen(Option.fromNullable),
        Effect.mapError(() => new NotFoundError({ message: "Asset not found" })),
      );

    return result;
  },
  Effect.onError((e) =>
    Effect.logError("Failed to handle asset.memberHasAccessToAsset", { cause: e }),
  ),
);

export const AssetApiLive = HttpApiBuilder.group(Api, "Assets", (handlers) =>
  handlers
    .handle(
      "getBanner",
      Effect.fn("asset.getBanner")(function* () {
        const { member } = yield* CurrentOrgAndMember;
        const { getFile } = yield* S3Service;
        const request = yield* HttpServerRequest.HttpServerRequest;

        const key = request.url.replace("/asset/banner/", "");

        yield* memberHasAccessToAsset(member.id, key);

        const file = yield* getFile({
          key,
          cdn: "aphrodite",
          expireIn: Duration.toSeconds(ASSERT_SIGNED_URL_EXPIRY),
        }).pipe(
          Effect.mapError(
            () => new S3Error({ cause: new GetFileCause({ message: "Failed to get file" }) }),
          ),
        );

        return HttpServerResponse.redirect(file, {
          status: 302,
          headers: {
            "Cache-Control": `private, max-age=${Duration.toSeconds(ASSERT_CACHE_MAX_AGE)}`,
          },
        });
      }),
    )
    .handle(
      "getImage",
      Effect.fn("asset.getImage")(function* () {
        const { member } = yield* CurrentOrgAndMember;
        const { getFile } = yield* S3Service;
        const db = yield* PrismaService;
        const request = yield* HttpServerRequest.HttpServerRequest;

        // Strip query string before parsing the path to avoid it leaking into the key
        const path = request.url.split("?")[0].replace("/asset/image/", "");
        const [id] = path.split("/");

        yield* Effect.log(`Asset ID: ${id}`);

        if (!id) {
          return yield* Effect.fail(new NotFoundError({ message: "Asset not found" }));
        }

        const imageUpload = yield* db.fileUpload
          .findUnique({
            where: { id, status: "Uploaded" },
          })
          .pipe(
            Effect.mapError((error) => new DbError({ message: error.message })),
            Effect.andThen(Option.fromNullable),
            Effect.mapError(() => new NotFoundError({ message: "Asset not found" })),
          );

        if (!imageUpload.mimeType.startsWith("image/")) {
          return yield* Effect.fail(
            new MemberHasNoAccessToAssetError({ message: "You do not have access to this asset" }),
          );
        }

        yield* hasAccessToFile({ fileId: imageUpload.id, memberId: member.id });

        const file = yield* getFile({
          key: imageUpload.objectUrl,
          cdn: imageUpload.bucket,
          fileName: imageUpload.fileName,
          expireIn: Duration.toSeconds(ASSERT_SIGNED_URL_EXPIRY),
        }).pipe(
          Effect.mapError(
            () => new S3Error({ cause: new GetFileCause({ message: "Failed to get file" }) }),
          ),
          Effect.onError((e) => Effect.logError("Failed to get file", { cause: e })),
        );

        return HttpServerResponse.redirect(file, {
          status: 302,
          headers: {
            "Cache-Control": `private, max-age=${Duration.toSeconds(ASSERT_CACHE_MAX_AGE)}`,
          },
        });
      }),
    ),
).pipe(Layer.provide(OrgMiddlewareLive));

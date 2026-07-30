import { HttpApiBuilder, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option } from "effect";
import { Api } from "#api";
import { DbError, MemberHasNoAccessToAssetError } from "#errors/index";
import { CurrentOrgAndMember, OrgMiddlewareLive } from "#middleware/index";
import { hasAccessToFile } from "#utils/fileUploadAccess";

const ASSET_SIGNED_URL_EXPIRY = Duration.days(7);
const ASSET_CACHE_MAX_AGE = Duration.subtract(ASSET_SIGNED_URL_EXPIRY, Duration.hours(1));
const ASSET_CACHE_CONTROL = `private, max-age=${Duration.toSeconds(ASSET_CACHE_MAX_AGE)}`;

const wantsPresignedUrlJson = (query: string | undefined) =>
  new URLSearchParams(query).get("redirect") === "false";

// Consumed by the dashboard service worker's asset image cache: a
// credentialed cors fetch may not follow the cross-origin 302 to R2, so the
// worker asks for the presigned URL as JSON and fetches the object itself.
const presignedUrlResponse = (file: string) =>
  HttpServerResponse.unsafeJson({ url: file }, { headers: { "Cache-Control": "no-store" } });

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

        // Strip query string before parsing the path to avoid it leaking into the key
        const [rawPath = "", query] = request.url.split("?");
        const key = rawPath.replace("/asset/banner/", "");

        yield* memberHasAccessToAsset(member.id, key);

        const file = yield* getFile({
          key,
          cdn: "aphrodite",
          expireIn: Duration.toSeconds(ASSET_SIGNED_URL_EXPIRY),
          cacheControl: ASSET_CACHE_CONTROL,
        });

        if (wantsPresignedUrlJson(query)) return presignedUrlResponse(file);

        return HttpServerResponse.redirect(file, {
          status: 302,
          headers: {
            "Cache-Control": ASSET_CACHE_CONTROL,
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
        const [rawPath = "", query] = request.url.split("?");
        const path = rawPath.replace("/asset/image/", "");
        const [id] = path.split("/");

        yield* Effect.annotateCurrentSpan("asset.id", id);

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
          expireIn: Duration.toSeconds(ASSET_SIGNED_URL_EXPIRY),
          cacheControl: ASSET_CACHE_CONTROL,
        });

        if (wantsPresignedUrlJson(query)) return presignedUrlResponse(file);

        return HttpServerResponse.redirect(file, {
          status: 302,
          headers: {
            "Cache-Control": ASSET_CACHE_CONTROL,
          },
        });
      }),
    ),
).pipe(Layer.provide(OrgMiddlewareLive));

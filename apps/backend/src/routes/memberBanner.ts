import type { UpdateMemberBannerPayload } from "#api";
import { FileSystem, HttpServerRequest } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BadRequestError, GenericError, NotFoundError } from "@reintersect/effect/errors";
import { AnalyticsService, requireRasterImageType, S3Service } from "@reintersect/effect/services";
import { Effect } from "effect";
import { DbError } from "#errors/index";
import { scheduleImageTransform } from "#imageTransforms";
import { CurrentOrgAndMember, CurrentPaid } from "#middleware/index";
import { assetResponse, presignAssetObject } from "#utils/assetPresign";
import { requestedVariantSelector, resolveBannerVariant } from "#utils/assetVariants";

const MEMBER_BANNER_BUCKET = "aphrodite";
const MEMBER_BANNER_ROUTE = "/asset/member-banner/";

interface UpdateMemberBannerRequest {
  readonly payload: typeof UpdateMemberBannerPayload.Type;
}

export const updateMemberBanner = Effect.fn("member.updateMemberBanner")(
  function* ({
    payload: {
      banner: [banner],
      accent,
    },
  }: UpdateMemberBannerRequest) {
    const { user, member, org } = yield* CurrentPaid;
    const db = yield* PrismaService;
    const fs = yield* FileSystem.FileSystem;
    const { uploadFile } = yield* S3Service;
    const analytics = yield* AnalyticsService;

    const session = analytics.sessionFromAuth({ user, member, org });
    const upload = yield* Effect.fromNullable(banner).pipe(
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new BadRequestError({ message: "A banner image is required" })),
      ),
    );
    const contentType = yield* requireRasterImageType(upload.contentType);
    const key = `${member.id}/profile-banner/${createId()}`;
    const file = yield* fs
      .readFile(upload.path)
      .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));

    yield* Effect.annotateCurrentSpan("member.id", member.id);

    yield* uploadFile({ key, file, bucket: MEMBER_BANNER_BUCKET, contentType });

    const previous = yield* db.memberProfile
      .findUnique({ where: { memberId: member.id }, select: { bannerImage: true } })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to load member banner" })));

    yield* db.memberProfile
      .upsert({
        where: { memberId: member.id },
        create: { memberId: member.id, bannerImage: key, bannerAccent: accent },
        update: { bannerImage: key, bannerAccent: accent, bannerTransformedAt: null },
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to update member banner" })));

    yield* scheduleImageTransform(
      {
        _tag: "member-banner",
        id: member.id,
        previousImageKey: previous?.bannerImage ?? undefined,
      },
      key,
    );

    yield* session.capture("member_profile_updated", { fields: ["banner"] });
  },
  Effect.onError((cause) =>
    Effect.logError("Failed to handle member.updateMemberBanner", { cause }),
  ),
);

export const getMemberBanner = Effect.gen(function* () {
  const { member } = yield* CurrentOrgAndMember;
  const db = yield* PrismaService;
  const request = yield* HttpServerRequest.HttpServerRequest;

  const [rawPath = "", query] = request.url.split("?");
  const key = rawPath.replace(MEMBER_BANNER_ROUTE, "");

  const profile = yield* db.memberProfile
    .findFirst({
      where: {
        bannerImage: key,
        member: { organizationId: member.organizationId, deactivated: false },
      },
      select: { bannerTransformedAt: true },
    })
    .pipe(
      Effect.mapError((error) => new DbError({ message: error.message })),
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new NotFoundError({ message: "Asset not found" })),
      ),
    );

  const selector = yield* requestedVariantSelector(query);
  const resolved = resolveBannerVariant({
    imageKey: key,
    imageTransformedAt: profile.bannerTransformedAt,
    selector,
  });
  const url = yield* presignAssetObject({ key: resolved.key, bucket: resolved.bucket });

  return assetResponse({ url, pending: resolved.pending, query });
}).pipe(Effect.withSpan("asset.getMemberBanner"));

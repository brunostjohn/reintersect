import { RateLimiter } from "@effect/experimental";
import { FileSystem, HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BadRequestError,
  GenericError,
  NotFoundError,
  RateLimitError,
} from "@reintersect/effect/errors";
import { CUSTOM_EMOJI_MAX_BYTES, RASTER_IMAGE_MIME_TYPES } from "@reintersect/effect/imageVariants";
import { CustomEmojiMeaningSchema, CustomEmojiNameSchema } from "@reintersect/effect/schema";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
import { Array, Duration, Effect, Layer, Option, Predicate, Schema } from "effect";
import { Api } from "#api";
import { CustomEmojiNameInvalidError, CustomEmojiNameTakenError, DbError } from "#errors/index";
import { scheduleImageTransform } from "#imageTransforms";
import { CurrentPaid, PaidMiddlewareLive } from "#middleware/index";

const CUSTOM_EMOJI_UPLOADS_PER_HOUR = 30;

const NAME_TAKEN_MESSAGE = "That name is already taken";
const MEANING_INVALID_MESSAGE = "Keep the meaning to one line under 120 characters";

const isRasterImageMimeTypeLiteral = Schema.is(Schema.Literal(...RASTER_IMAGE_MIME_TYPES));

const customEmojiUploadKey = (memberId: string) => `customEmoji::upload::${memberId}`;

export const CustomEmojiApiLive = HttpApiBuilder.group(Api, "CustomEmoji", (handlers) =>
  handlers.handle(
    "create",
    Effect.fn("customEmoji.create")(
      function* ({ payload: { name, teamId, meaning: meaningField, file } }) {
        const { member, org, user } = yield* CurrentPaid;
        const db = yield* PrismaService;
        const fs = yield* FileSystem.FileSystem;
        const { uploadFile } = yield* S3Service;
        const ratelimiter = yield* RateLimiter.RateLimiter;
        const analytics = yield* AnalyticsService;

        const normalizedName = yield* Schema.decode(CustomEmojiNameSchema)(name).pipe(
          Effect.catchTag("ParseError", () =>
            Effect.fail(
              new CustomEmojiNameInvalidError({
                message: "Use 2 to 32 lowercase letters, numbers, or - _ + .",
                reason: "format",
              }),
            ),
          ),
          Effect.filterOrFail(
            (candidate) => !isStandardEmojiShortcode(candidate),
            () =>
              new CustomEmojiNameInvalidError({
                message: "That name belongs to a standard emoji",
                reason: "reserved",
              }),
          ),
        );

        const meaning = yield* Option.match(
          Option.filter(meaningField, (value) => value.trim().length > 0),
          {
            onNone: () => Effect.succeed(null),
            onSome: (value) =>
              Schema.decode(CustomEmojiMeaningSchema)(value).pipe(
                Effect.catchTag("ParseError", () =>
                  Effect.fail(new BadRequestError({ message: MEANING_INVALID_MESSAGE })),
                ),
              ),
          },
        );

        const scopedTeamId = yield* Option.match(teamId, {
          onNone: () => Effect.succeed(Option.none<string>()),
          onSome: (id) =>
            db.team
              .findFirst({
                where: {
                  id,
                  orgId: org.id,
                  teamMembers: { some: { memberId: member.id, disabled: false } },
                },
                select: { id: true },
              })
              .pipe(
                Effect.mapError(() => new DbError({ message: "Failed to find circle" })),
                Effect.flatMap(Option.fromNullable),
                Effect.catchTag("NoSuchElementException", () =>
                  Effect.fail(new NotFoundError({ message: "Circle not found" })),
                ),
                Effect.map((team) => Option.some(team.id)),
              ),
        });

        const contentType = yield* Effect.liftPredicate(
          file.contentType.toLowerCase(),
          isRasterImageMimeTypeLiteral,
          () =>
            new BadRequestError({
              message: "Only JPEG, PNG, WebP, GIF and AVIF images are supported",
            }),
        );

        yield* fs.stat(file.path).pipe(
          Effect.mapError(() => new GenericError({ message: "Failed to read file" })),
          Effect.filterOrFail(
            (info) => Number(info.size) <= CUSTOM_EMOJI_MAX_BYTES,
            () => new BadRequestError({ message: "Emoji images must be 2 MB or smaller" }),
          ),
        );

        yield* ratelimiter
          .consume({
            key: customEmojiUploadKey(member.id),
            limit: CUSTOM_EMOJI_UPLOADS_PER_HOUR,
            window: Duration.hours(1),
            onExceeded: "fail",
            algorithm: "fixed-window",
          })
          .pipe(Effect.mapError((error) => new RateLimitError({ message: error.message })));

        yield* Effect.all(
          [
            db.customEmoji.findFirst({
              where: { organizationId: org.id, activeName: normalizedName },
              select: { id: true },
            }),
            db.customEmojiAlias.findFirst({
              where: { organizationId: org.id, name: normalizedName },
              select: { id: true },
            }),
          ],
          { concurrency: "unbounded" },
        ).pipe(
          Effect.mapError(() => new DbError({ message: "Failed to check custom emoji name" })),
          Effect.filterOrFail(
            (holders) => Array.every(holders, Predicate.isNull),
            () => new CustomEmojiNameTakenError({ message: NAME_TAKEN_MESSAGE }),
          ),
        );

        const customEmojiId = createId();
        const key = `customEmoji/${customEmojiId}/${createId()}.${contentType.split("/")[1]}`;
        const bytes = yield* fs
          .readFile(file.path)
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));

        yield* Effect.annotateCurrentSpan({ customEmojiId, orgId: org.id, contentType });

        yield* uploadFile({ key, file: bytes, bucket: "apollo", contentType });

        const lostNameRace = yield* db.customEmoji
          .create({
            data: {
              id: customEmojiId,
              organizationId: org.id,
              teamId: Option.getOrNull(scopedTeamId),
              addedByMemberId: member.id,
              name: normalizedName,
              activeName: normalizedName,
              image: key,
              meaning,
            },
            select: { id: true },
          })
          .pipe(
            Effect.as(false),
            Effect.catchTag("PrismaUniqueConstraintError", () => Effect.succeed(true)),
            Effect.mapError(() => new DbError({ message: "Failed to save custom emoji" })),
          );

        yield* Effect.logWarning("Orphaned custom emoji object after a name race", { key }).pipe(
          Effect.zipRight(
            Effect.fail(new CustomEmojiNameTakenError({ message: NAME_TAKEN_MESSAGE })),
          ),
          Effect.when(() => lostNameRace),
        );

        yield* scheduleImageTransform({ _tag: "emoji", id: customEmojiId }, key);

        const session = analytics.sessionFromAuth(
          { user, member, org },
          { circleId: Option.getOrUndefined(scopedTeamId) },
        );

        yield* session.capture("custom_emoji_added", {
          custom_emoji_id: customEmojiId,
          mime_type: contentType,
          has_meaning: meaning !== null,
          ...Option.match(scopedTeamId, {
            onNone: () => ({ scope: "workspace" as const }),
            onSome: (circleId) => ({ scope: "circle" as const, target_circle_id: circleId }),
          }),
        });

        return { id: customEmojiId };
      },
      Effect.onError((cause) => Effect.logError("Failed to handle customEmoji.create", { cause })),
    ),
  ),
).pipe(Layer.provide(PaidMiddlewareLive));

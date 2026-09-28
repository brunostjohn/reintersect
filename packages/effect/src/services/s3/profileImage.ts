import { createId } from "@paralleldrive/cuid2";
import { Effect } from "effect";
import { BadRequestError } from "#errors/generic";
import { isRasterImageMimeType } from "#imageVariants/index";
import { S3Service } from "./service";

export const requireRasterImageType = (contentType: string) =>
  Effect.liftPredicate(
    contentType.toLowerCase(),
    isRasterImageMimeType,
    () =>
      new BadRequestError({ message: "Only JPEG, PNG, WebP, GIF and AVIF images are supported" }),
  );

interface UploadProfileImageBytesOptions {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly prefix: string;
}

export const uploadProfileImageBytes = Effect.fn("s3.uploadProfileImageBytes")(function* ({
  bytes,
  contentType,
  prefix,
}: UploadProfileImageBytesOptions) {
  const { uploadFile } = yield* S3Service;

  const imageType = yield* requireRasterImageType(contentType);
  const key = `${prefix}/${createId()}.${imageType.split("/")[1]}`;

  yield* uploadFile({ key, file: bytes, contentType: imageType });

  return key;
});

interface UploadOrgImageBytesOptions {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly orgId: string;
}

export const uploadOrgImageBytes = ({ bytes, contentType, orgId }: UploadOrgImageBytesOptions) =>
  uploadProfileImageBytes({ bytes, contentType, prefix: `orgProfiles/${orgId}` });

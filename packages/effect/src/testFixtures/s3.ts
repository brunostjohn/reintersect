import type { UploadFileOptions } from "@/services/s3";
import { Context, Effect, Layer } from "effect";
import { S3Service } from "@/services";

interface StoredFile {
  key: string;
  file: UploadFileOptions["file"];
  bucket: "apollo" | "aphrodite";
}

export class S3Test extends Context.Tag("@reintersect/effect/testFixtures/s3")<
  S3Test,
  {
    getUploadedFiles: Effect.Effect<StoredFile[]>;
  }
>() {}

const S3TestLive = Layer.effect(
  S3Test,
  Effect.sync(() => {
    const uploadedFiles = [] as StoredFile[];

    return {
      getUploadedFiles: Effect.succeed(uploadedFiles),
    };
  }),
);

const S3TestService = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const s3 = yield* S3Test;

    return {
      _tag: "@reintersect/backend/s3/S3Service" as const,
      uploadFile: Effect.fn("s3.uploadFile.test")(function* ({
        key,
        file,
        bucket = "apollo",
      }: UploadFileOptions) {
        const files = yield* s3.getUploadedFiles;
        files.push({ key, file, bucket });
        return { $metadata: {} } as any;
      }),
      getFile: ({
        key,
        cdn = "apollo",
      }: {
        key?: string | null;
        cdn?: string;
        expireIn?: number;
      }) => {
        if (!key) return Effect.succeed(`https://${cdn}.cdn.reintersect.com/missing`);
        return Effect.succeed(`https://${cdn}.cdn.reintersect.com/${key}`);
      },
    };
  }),
);

export const S3TestLayer = Layer.mergeAll(
  S3TestLive,
  S3TestService.pipe(Layer.provide(S3TestLive)),
);

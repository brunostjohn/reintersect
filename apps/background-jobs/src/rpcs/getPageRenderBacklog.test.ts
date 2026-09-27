import type { FileTransformStatus } from "@reintersect/database";
import type { RetoolContext } from "retoolrpc";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { RENDERED_PAGES_MAX } from "@reintersect/effect/imageVariants";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref } from "effect";
import { RetoolRPCService } from "#retoolRpc/rpcService";
import { GetPageRenderBacklog } from "./getPageRenderBacklog";

interface Backlog {
  readonly files: number;
  readonly pages: number;
  readonly renderedPagesMax: number;
}

type RegisteredRun = (
  payload: object,
  context: RetoolContext,
) => Effect.Effect<Backlog, unknown, PrismaService>;

interface SeedUploadOptions {
  readonly fileName?: string;
  readonly fileSize?: number;
  readonly mimeType?: string;
  readonly pageCount: number | null;
  readonly renderedPageCount: number;
  readonly transformStatus?: FileTransformStatus;
}

const registeredRun = Effect.gen(function* () {
  const runs = yield* Ref.make<ReadonlyArray<RegisteredRun>>([]);
  const retool = {
    register: ({ run }: { readonly run: RegisteredRun }) =>
      Ref.update(runs, (current) => [...current, run]),
  } as unknown as RetoolRPCService;

  yield* Layer.build(
    GetPageRenderBacklog.layer.pipe(Layer.provide(Layer.succeed(RetoolRPCService, retool))),
  );

  return yield* Array.head(yield* Ref.get(runs));
});

describe("GetPageRenderBacklog", () => {
  it.scoped("counts completed paged uploads and the pages the backfill would still render", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const run = yield* registeredRun;
      const backlog = run({}, {} as RetoolContext);

      const seedUpload = (options: SeedUploadOptions) =>
        db.fileUpload.create({
          data: {
            bucket: "aphrodite",
            fileName: "upload.pdf",
            fileSize: 10,
            memberId: BRUNO_MEMBER_ID,
            mimeType: "application/pdf",
            objectUrl: `uploads/${createId()}`,
            status: "Uploaded",
            transformStatus: "Completed",
            ...options,
          },
        });

      const before = yield* backlog;

      yield* seedUpload({ pageCount: 5, renderedPageCount: 1 });
      yield* seedUpload({ pageCount: 30, renderedPageCount: 3 });
      yield* seedUpload({
        fileName: "Plan.pages",
        mimeType: "",
        pageCount: 3,
        renderedPageCount: 1,
      });
      yield* seedUpload({ pageCount: 4, renderedPageCount: 4 });
      yield* seedUpload({ pageCount: 5, renderedPageCount: 0, transformStatus: "Pending" });
      yield* seedUpload({ pageCount: 1, renderedPageCount: 0 });
      yield* seedUpload({ fileSize: 60 * 1024 * 1024, pageCount: 5, renderedPageCount: 1 });
      yield* seedUpload({ mimeType: "image/png", pageCount: null, renderedPageCount: 0 });
      yield* seedUpload({
        fileName: "brief.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        pageCount: 5,
        renderedPageCount: 0,
      });

      const after = yield* backlog;

      expect(after.renderedPagesMax).toBe(RENDERED_PAGES_MAX);
      expect(after.files - before.files).toBe(3);
      expect(after.pages - before.pages).toBe(4 + (RENDERED_PAGES_MAX - 3) + 2);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

import type { ImportedImage } from "#chatImport/images/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { uploadOrgImageBytes } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option } from "effect";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

const LOGO_IMPORT_STATUSES: ReadonlyArray<ChatImportRow["status"]> = ["active", "completed"];

interface ApplyWorkspaceLogoOptions<E, R> {
  readonly importId: string;
  readonly download: (iconUrl: string) => Effect.Effect<ImportedImage, E, R>;
}

export const applyWorkspaceLogo = Effect.fn("chatImport.applyWorkspaceLogo")(function* <E, R>({
  importId,
  download,
}: ApplyWorkspaceLogoOptions<E, R>) {
  const db = yield* PrismaService;
  const transforms = yield* ImageTransformScheduler;

  yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
  yield* Effect.gen(function* () {
    const imported = yield* db.chatImport.findUniqueOrThrow({
      where: { id: importId },
      select: {
        status: true,
        organizationId: true,
        logoAppliedAt: true,
        sourceWorkspaceIconUrl: true,
        organization: { select: { logo: true } },
      },
    });
    const iconUrl = Option.fromNullable(imported.sourceWorkspaceIconUrl);

    if (!Array.contains(LOGO_IMPORT_STATUSES, imported.status)) return;
    if (imported.organization.logo !== null) return;
    if (imported.logoAppliedAt !== null) return;
    if (Option.isNone(iconUrl)) return;

    const icon = yield* download(iconUrl.value);
    const key = yield* uploadOrgImageBytes({ ...icon, orgId: imported.organizationId });
    const appliedAt = new Date(yield* Clock.currentTimeMillis);

    const { count } = yield* db.organization.updateMany({
      where: { id: imported.organizationId, logo: null },
      data: { logo: key, imageTransformedAt: null },
    });

    if (count === 0) return;

    yield* db.chatImport.update({ where: { id: importId }, data: { logoAppliedAt: appliedAt } });
    yield* transforms.scheduleTransform({ _tag: "org", id: imported.organizationId }, key);
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Skipped the imported workspace logo", { cause, importId }),
    ),
  );
});

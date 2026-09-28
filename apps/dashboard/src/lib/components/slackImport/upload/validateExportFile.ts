import { Array, Either } from "effect";

export const SLACK_EXPORT_MAX_PART_BYTES = 2 * 1024 ** 3;

export type ExportFileRejection = "not_zip" | "empty" | "too_large";

export type ExportFileShape = Pick<File, "name" | "type" | "size">;

export interface ExportPartIdentity {
  readonly fileName: string;
  readonly sizeBytes: number;
}

export const validateExportFile = <F extends ExportFileShape>(
  file: F,
): Either.Either<F, ExportFileRejection> => {
  if (!file.name.toLowerCase().endsWith(".zip")) return Either.left("not_zip");
  if (file.size <= 0) return Either.left("empty");
  if (file.size > SLACK_EXPORT_MAX_PART_BYTES) return Either.left("too_large");

  return Either.right(file);
};

export const sameExportPart = (left: ExportPartIdentity, right: ExportPartIdentity) =>
  left.fileName === right.fileName && left.sizeBytes === right.sizeBytes;

export const fileIdentity = (file: ExportFileShape): ExportPartIdentity => ({
  fileName: file.name,
  sizeBytes: file.size,
});

export const exportPartKey = (importId: string, file: ExportFileShape) =>
  `${importId}:${file.size}:${file.name}`;

export const dedupeExportFiles = <F extends ExportFileShape>(files: ReadonlyArray<F>) =>
  Array.dedupeWith(files, (left, right) => sameExportPart(fileIdentity(left), fileIdentity(right)));

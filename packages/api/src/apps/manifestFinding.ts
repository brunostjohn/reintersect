import type { ReintersectAppManifestInvalidReason } from "./types";
import { makeReintersectApiErrorPath } from "#errors/common";
import { ReintersectAppManifestInvalidError } from "./deployErrors";

interface ManifestFindingOptions {
  readonly reason: ReintersectAppManifestInvalidReason;
  readonly message: string;
  readonly path: ReadonlyArray<string | number>;
}

export const manifestFinding = ({ reason, message, path }: ManifestFindingOptions) =>
  new ReintersectAppManifestInvalidError({
    reason,
    message,
    path: makeReintersectApiErrorPath(path),
  });

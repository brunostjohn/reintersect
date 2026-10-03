import type { SlackImportRow } from "$lib/components/slackImport/types";
import { Match } from "effect";

export const circlesCreationPhase = (status: SlackImportRow["circlesStatus"] | undefined) =>
  Match.value(status).pipe(
    Match.whenOr("queued", "running", () => "creating" as const),
    Match.when("failed", () => "failed" as const),
    Match.orElse(() => "settled" as const),
  );

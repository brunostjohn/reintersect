import type { ChatImportRow } from "$lib/components/chatImport/types";
import { Match } from "effect";

export const circlesCreationPhase = (status: ChatImportRow["circlesStatus"] | undefined) =>
  Match.value(status).pipe(
    Match.whenOr("queued", "running", () => "creating" as const),
    Match.when("failed", () => "failed" as const),
    Match.orElse(() => "settled" as const),
  );

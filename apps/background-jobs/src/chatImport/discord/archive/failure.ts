import type { ChatImportFailureCode } from "#chatImport/types";
import {
  DceExportDecodeError,
  DceExportMissingError,
  DceMarkdownRenderedError,
} from "@reintersect/discord-export";
import { Match } from "effect";
import { failureCodeFor } from "#chatImport/runState";

export const discordExportFailureCode = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(
      Match.instanceOf(DceMarkdownRenderedError),
      (): ChatImportFailureCode => "exportMarkdownRendered",
    ),
    Match.whenOr(
      Match.instanceOf(DceExportDecodeError),
      Match.instanceOf(DceExportMissingError),
      (): ChatImportFailureCode => "exportInvalid",
    ),
    Match.orElse(failureCodeFor),
  );

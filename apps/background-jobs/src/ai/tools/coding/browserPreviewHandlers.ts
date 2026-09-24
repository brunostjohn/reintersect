import type { Tool } from "@effect/ai";
import type { BrowserOpenPreview } from "./tools";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { previewPublicConfiguration } from "#services/codingPreviewRegistry";
import { CodingWorkspace } from "#services/codingWorkspace";
import { requestBrowser } from "./browserHandlers";
import { BrowserActionResult } from "./browserSchemas";
import { CodingActionableError } from "./errors";

const previewNotFound = new CodingActionableError({
  code: "PREVIEW_NOT_FOUND",
  message: "This conversation has no preview with that ID.",
  suggestedRecovery: "Call ListPreviews and pass a preview ID it returns.",
});

const publicOriginUnavailable = new CodingActionableError({
  code: "BROWSER_FAILED",
  message: "Public preview origins are not configured in this environment.",
  suggestedRecovery: "Open the preview with origin loopback.",
});

export const BrowserOpenPreviewLive = Effect.fn("ai.BrowserOpenPreviewLive")(function* (
  input: Tool.Parameters<typeof BrowserOpenPreview>,
) {
  const workspace = yield* CodingWorkspace;
  const db = yield* PrismaService;

  const { root } = yield* previewPublicConfiguration;
  const lease = yield* workspace.sandbox();
  const preview = yield* db.memberAgentConversationCodingPreview
    .findFirst({ where: { id: input.previewId, sandboxId: lease.row.id } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(previewNotFound),
          onSome: Effect.succeed,
        }),
      ),
    );
  const requested = input.path ?? "/";
  const path = requested.startsWith("/") ? requested : `/${requested}`;

  if (input.origin === "public" && root === "") return yield* publicOriginUnavailable;

  const params =
    input.origin === "public"
      ? {
          url: `https://${preview.hostname}${path}`,
          route: { host: preview.hostname, port: preview.port, protocol: preview.protocol },
        }
      : { url: `${preview.protocol}://127.0.0.1:${preview.port}${path}` };

  return yield* requestBrowser({ op: "openPreview", params, result: BrowserActionResult });
});

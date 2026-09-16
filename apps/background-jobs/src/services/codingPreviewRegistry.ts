import type { MemberAgentConversationCodingPreview } from "@reintersect/database";
import type { PreviewSummary } from "#ai/tools/coding/previewSchemas";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Config, Effect, Option } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";

export const previewPublicConfiguration = Config.all({
  root: Config.string("PREVIEW_PROXY_ROOT").pipe(Config.withDefault("")),
  publicPort: Config.option(Config.integer("PREVIEW_PROXY_PUBLIC_PORT")),
});

export const previewCommandEnvironment = Config.map(
  previewPublicConfiguration,
  ({ root }): Record<string, string> =>
    root === "" ? {} : { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: `.${root}` },
);

const previewStatuses = {
  WaitingForServer: "waiting_for_server",
  Active: "active",
  Stopped: "stopped",
  Unavailable: "unavailable",
} as const;

interface PreviewSummaryOptions {
  readonly preview: MemberAgentConversationCodingPreview;
  readonly publicPort: Option.Option<number>;
  readonly repositoryId?: string;
}

export const previewSummary = ({ preview, publicPort, repositoryId }: PreviewSummaryOptions) =>
  ({
    previewId: preview.id,
    repositoryId,
    commandId: preview.commandId ?? undefined,
    name: preview.name ?? undefined,
    port: preview.port,
    protocol: preview.protocol,
    url: Option.match(publicPort, {
      onNone: () => `https://${preview.hostname}`,
      onSome: (port) => `https://${preview.hostname}:${port}`,
    }),
    status: previewStatuses[preview.state],
  }) satisfies PreviewSummary;

export const listPreviews = Effect.fn("codingPreview.list")(function* () {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;

  const { publicPort } = yield* previewPublicConfiguration;
  const previews = yield* db.memberAgentConversationCodingPreview.findMany({
    where: { sandbox: { conversationId } },
    orderBy: { createdAt: "asc" },
    include: { repository: { select: { githubRepositoryId: true } } },
  });

  return previews.map((preview) =>
    previewSummary({ preview, publicPort, repositoryId: preview.repository?.githubRepositoryId }),
  );
});

interface CapturePreviewOutcomeOptions {
  readonly event:
    | "agent_coding_preview_activated"
    | "agent_coding_preview_unpublished"
    | "agent_coding_preview_activation_failed";
  readonly preview: MemberAgentConversationCodingPreview;
}

export const capturePreviewOutcome = Effect.fn("codingPreview.captureOutcome")(
  function* (options: CapturePreviewOutcomeOptions) {
    const analytics = yield* AnalyticsService;
    const { memberId, orgId, userId } = yield* CurrentUser;
    const { conversationId } = yield* CodingConversationContext;

    const properties = {
      conversation_id: conversationId,
      preview_id: options.preview.id,
      repository_id: options.preview.repositoryId ?? undefined,
      command_id: options.preview.commandId ?? undefined,
      protocol: options.preview.protocol,
    };
    const subject = analytics.forSubject({ memberId, orgId, userId });

    yield* subject.capture(options.event, properties);
  },
  Effect.catchAllCause(() => Effect.logWarning("Preview analytics could not be recorded")),
);

export const stopPreview = Effect.fn("codingPreview.stop")(function* (previewId: string) {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;

  const { publicPort } = yield* previewPublicConfiguration;
  const preview = yield* Effect.fromNullable(
    yield* db.memberAgentConversationCodingPreview.findFirst({
      where: { id: previewId, sandbox: { conversationId } },
      include: { repository: { select: { githubRepositoryId: true } } },
    }),
  ).pipe(
    Effect.catchTag(
      "NoSuchElementException",
      () =>
        new CodingActionableError({
          code: "PREVIEW_NOT_FOUND",
          message: "The preview was not found in this conversation.",
          suggestedRecovery: "Use ListPreviews to find the current preview IDs.",
        }),
    ),
  );
  const changed = yield* db.memberAgentConversationCodingPreview.updateMany({
    where: { id: preview.id, state: { not: "Stopped" } },
    data: { state: "Stopped" },
  });
  yield* capturePreviewOutcome({ event: "agent_coding_preview_unpublished", preview }).pipe(
    Effect.when(() => changed.count === 1),
  );

  return previewSummary({
    preview: { ...preview, state: "Stopped" },
    publicPort,
    repositoryId: preview.repository?.githubRepositoryId,
  });
});

import type { MemberAgentConversationCodingPreview } from "@reintersect/database";
import type {
  PreviewProbeReason,
  PreviewSummary,
  ShowPreviewParameters,
  ShowPreviewResult,
} from "#ai/tools/coding/previewSchemas";
import type { CodingSandboxLease } from "./codingWorkspaceTypes";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Config, Effect, Option, Ref, type Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";
import { previewReady } from "./codingPreviewReadiness";
import { CodingSandboxLeaseCache } from "./codingWorkspaceTypes";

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
  readonly reason?: PreviewProbeReason;
}

export const previewSummary = ({
  preview,
  publicPort,
  repositoryId,
  reason,
}: PreviewSummaryOptions) =>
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
    reason,
  }) satisfies PreviewSummary;

interface PreviewProbeSession {
  readonly wrapper: CodingSandboxLease["wrapper"];
  readonly sessionId: string;
}

const previewProbeSession = Effect.fn("codingPreview.probeSession")(function* (
  conversationId: string,
) {
  const leaseCache = yield* Effect.serviceOption(CodingSandboxLeaseCache);

  const lease = yield* Option.match(leaseCache, {
    onNone: () => Effect.succeedNone,
    onSome: (leases) =>
      Ref.get(leases).pipe(
        Effect.map((current) => Option.fromNullable(current.get(conversationId))),
      ),
  });

  return yield* Option.match(lease, {
    onNone: () => Effect.succeedNone,
    onSome: ({ wrapper }) =>
      wrapper.runtimeSession.pipe(
        Effect.map(({ id }) => Option.some<PreviewProbeSession>({ wrapper, sessionId: id })),
        Effect.orElseSucceed(Option.none<PreviewProbeSession>),
      ),
  });
});

const activePreviewReason = Effect.fn("codingPreview.reprobe")(function* (
  preview: MemberAgentConversationCodingPreview,
  session: Option.Option<PreviewProbeSession>,
) {
  const db = yield* PrismaService;

  const probing = Option.filter(
    session,
    ({ sessionId }) => preview.state === "Active" && preview.runtimeSessionId === sessionId,
  );

  if (Option.isNone(probing)) return Option.none<PreviewProbeReason>();

  const reason = yield* previewReady({
    wrapper: probing.value.wrapper,
    port: preview.port,
    protocol: preview.protocol,
    attempts: 1,
  }).pipe(Effect.option, Effect.map(Option.flatten));

  yield* db.memberAgentConversationCodingPreview
    .updateMany({ where: { id: preview.id, state: "Active" }, data: { state: "WaitingForServer" } })
    .pipe(Effect.when(() => Option.isSome(reason)));

  return reason;
});

export const listPreviews = Effect.fn("codingPreview.list")(function* () {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;

  const { publicPort } = yield* previewPublicConfiguration;
  const previews = yield* db.memberAgentConversationCodingPreview.findMany({
    where: { sandbox: { conversationId } },
    orderBy: { createdAt: "asc" },
    include: { repository: { select: { githubRepositoryId: true } } },
  });
  const session = yield* previewProbeSession(conversationId);

  return yield* Effect.forEach(
    previews,
    (preview) =>
      activePreviewReason(preview, session).pipe(
        Effect.map((reason) =>
          previewSummary({
            preview: Option.isSome(reason)
              ? { ...preview, state: "WaitingForServer" as const }
              : preview,
            publicPort,
            repositoryId: preview.repository?.githubRepositoryId,
            reason: Option.getOrUndefined(reason),
          }),
        ),
      ),
    { concurrency: 4 },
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
      port: options.preview.port,
      protocol: options.preview.protocol,
    };
    const subject = analytics.forSubject({ memberId, orgId, userId });

    yield* subject.capture(options.event, properties);
  },
  Effect.catchAllCause(() => Effect.logWarning("Preview analytics could not be recorded")),
);

const conversationPreview = Effect.fn("codingPreview.find")(function* (previewId: string) {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;

  return yield* Effect.fromNullable(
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
});

export const showPreview = Effect.fn("codingPreview.show")(function* ({
  previewId,
  path = "/",
}: Schema.Struct.Type<typeof ShowPreviewParameters>) {
  const { publicPort } = yield* previewPublicConfiguration;
  const preview = yield* conversationPreview(previewId);

  return {
    ...previewSummary({
      preview,
      publicPort,
      repositoryId: preview.repository?.githubRepositoryId,
    }),
    path,
  } satisfies ShowPreviewResult;
});

export const stopPreview = Effect.fn("codingPreview.stop")(function* (previewId: string) {
  const db = yield* PrismaService;

  const { publicPort } = yield* previewPublicConfiguration;
  const preview = yield* conversationPreview(previewId);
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

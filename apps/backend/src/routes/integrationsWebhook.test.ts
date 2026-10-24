import { createHmac } from "node:crypto";
import { HttpApiSchema, HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { AddJobError } from "@reintersect/background-jobs/errors";
import { PrismaService } from "@reintersect/database";
import { WebhookPayloadError, WebhookSignatureError } from "@reintersect/effect/errors";
import { Linear } from "@reintersect/effect/schema";
import {
  GithubWebhooks,
  isSealedSecret,
  LinearWebhooks,
  sealIntegrationSecrets,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { ConfigProvider, Effect, Layer, Option, Schema, TestClock } from "effect";
import {
  scheduleGithubConnectorMemory,
  scheduleGithubConnectorSignals,
  scheduleLinearConnectorMemory,
  scheduleLinearConnectorSignals,
} from "#connectorMemorySync";
import { GithubInstallationOrganizations } from "#githubInstallationOrganizations";
import {
  githubWebhookHandler,
  granolaWebhookHandler,
  linearWebhookHandler,
} from "#routes/integrationsWebhook";

const ORG_ID = "org-connector";
const INSTALLATION_ID = "4711";
const LINEAR_ORG_ID = "linear-org-1";
const INTEGRATION_ID = "integration-granola";
const SIGNING_KEY = Buffer.from("granola-signing-key-fixture");
const WEBHOOK_SECRET = `whsec_${SIGNING_KEY.toString("base64")}`;
const WEBHOOK_ID = "whd_01JB7Q";
const NOW_MS = Date.parse("2026-09-17T12:00:00.000Z");
const DELIVERED_AT = new Date(NOW_MS);
const TIMESTAMP = String(Math.floor(NOW_MS / 1000));
const UNAUTHORIZED = 401;
const BAD_REQUEST = 400;

const decodeLinearPayload = Schema.decodeUnknownSync(Linear.WebhookPayload);

interface ScheduledJob {
  readonly jobId: string;
  readonly request: {
    readonly payload: Record<string, unknown>;
    readonly deduplication?: unknown;
    readonly delay?: number;
  };
}

const githubPayload = {
  action: "closed",
  installation: { id: Number(INSTALLATION_ID) },
  repository: { id: 8814, full_name: "reintersect/reintersect" },
  pull_request: {
    number: 12,
    title: "Add connector memories",
    body: "Reads pull requests into memory.",
    html_url: "https://github.com/reintersect/reintersect/pull/12",
    created_at: "2026-09-16T10:00:00Z",
    updated_at: "2026-09-17T10:05:00Z",
    merged: true,
    user: { login: "brunostjohn" },
  },
};

const linearPayload = decodeLinearPayload({
  action: "create",
  type: "Issue",
  createdAt: "2026-09-17T10:00:00.000Z",
  organizationId: LINEAR_ORG_ID,
  webhookId: "hook_1",
  webhookTimestamp: 1_789_000_000_000,
  data: {
    createdAt: "2026-09-16T10:00:00.000Z",
    id: "issue_1",
    identifier: "ABC-123",
    labelIds: [],
    labels: [],
    number: 123,
    previousIdentifiers: [],
    priority: 2,
    priorityLabel: "High",
    prioritySortOrder: 1,
    reactionData: {},
    sortOrder: 1,
    state: { color: "#fff", id: "state_1", name: "In Progress", type: "started" },
    stateId: "state_1",
    subscriberIds: [],
    team: { id: "team_1", key: "ABC", name: "Platform" },
    teamId: "team_1",
    title: "Connector memories",
    updatedAt: "2026-09-17T10:00:00.000Z",
    url: "https://linear.app/reintersect/issue/ABC-123/connector-memories",
  },
});

interface UpdateCall {
  readonly where: { readonly id: string };
  readonly data: Record<string, unknown>;
}

interface StubOptions {
  readonly integration: unknown;
  readonly scheduled: ScheduledJob[];
  readonly lookups?: unknown[];
  readonly updates?: UpdateCall[];
  readonly scheduleFails?: boolean;
}

const stubLayer = ({
  integration,
  scheduled,
  lookups = [],
  updates = [],
  scheduleFails = false,
}: StubOptions) =>
  Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    GithubInstallationOrganizations.Default.pipe(
      Layer.provideMerge(
        Layer.succeed(PrismaService, {
          workspaceIntegration: {
            findFirst: (call: unknown) => {
              lookups.push(call);

              return Effect.succeed(integration);
            },
            findUnique: () => Effect.succeed(integration),
            update: (call: UpdateCall) => {
              updates.push(call);

              return Effect.succeed({ id: call.where.id });
            },
          },
        } as unknown as PrismaService),
      ),
    ),
    Layer.succeed(BackgroundJobs, ((jobId: string, request: ScheduledJob["request"]) =>
      scheduleFails
        ? Effect.fail(new AddJobError({ jobId, originalError: Option.none() }))
        : Effect.sync(() => {
            scheduled.push({ jobId, request });
          })) as unknown as BackgroundJobs),
  );

describe("scheduleGithubConnectorMemory", () => {
  it.effect("queues a merged pull request for the workspace that installed the app", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      yield* scheduleGithubConnectorMemory({ event: "pull_request", payload: githubPayload }).pipe(
        Effect.provide(stubLayer({ integration: { organizationId: ORG_ID }, scheduled })),
      );

      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.jobId).toBe("extract-connector-memories");
      expect(scheduled[0]?.request.payload.organizationId).toBe(ORG_ID);
      expect(scheduled[0]?.request.deduplication).toStrictEqual({
        id: "connector:github:pr:reintersect/reintersect#12:merged",
      });
    }),
  );

  it.effect("queues nothing without an owner, for an unread event or a refused enqueue", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];
      const owned = { integration: { organizationId: ORG_ID }, scheduled };

      yield* scheduleGithubConnectorMemory({ event: "pull_request", payload: githubPayload }).pipe(
        Effect.provide(stubLayer({ integration: null, scheduled })),
      );
      yield* scheduleGithubConnectorMemory({ event: "push", payload: githubPayload }).pipe(
        Effect.provide(stubLayer(owned)),
      );
      yield* scheduleGithubConnectorMemory({ event: "pull_request", payload: githubPayload }).pipe(
        Effect.provide(stubLayer({ ...owned, scheduleFails: true })),
      );

      expect(scheduled).toStrictEqual([]);
    }),
  );
});

describe("scheduleLinearConnectorMemory", () => {
  it.effect("queues a created issue for the workspace that authorised Linear", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      yield* scheduleLinearConnectorMemory(linearPayload).pipe(
        Effect.provide(stubLayer({ integration: { organizationId: ORG_ID }, scheduled })),
      );

      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.request.deduplication).toStrictEqual({
        id: "connector:linear:issue:ABC-123:created",
      });
    }),
  );
});

const GITHUB_SECRET = "shhh-github";

const githubComment = {
  id: 555,
  body: "Settled in the product circle.",
  created_at: "2026-09-17T13:00:00Z",
  updated_at: "2026-09-17T13:00:00Z",
  user: { login: "fabia" },
};

const githubIssue = {
  number: 12,
  title: "Add connector memories",
  body: "Reads pull requests into memory.",
  html_url: "https://github.com/reintersect/reintersect/pull/12",
  created_at: "2026-09-16T10:00:00Z",
  updated_at: "2026-09-17T10:05:00Z",
  user: { login: "brunostjohn" },
};

const issueCommentBody = (issue: Record<string, unknown>) =>
  JSON.stringify({
    action: "created",
    comment: githubComment,
    issue,
    repository: githubPayload.repository,
    installation: githubPayload.installation,
  });

const githubDelivery = (body: string, event = "issue_comment") =>
  HttpServerRequest.fromWeb(
    new Request("https://api.reintersect.test/integrations/github/webhook", {
      method: "POST",
      headers: {
        "x-hub-signature-256": `sha256=${createHmac("sha256", GITHUB_SECRET).update(body).digest("hex")}`,
        "x-github-event": event,
        "x-github-delivery": "delivery-1",
      },
      body,
    }),
  );

interface GithubWebhookOptions extends StubOptions {
  readonly body: string;
  readonly event?: string;
}

const runGithubWebhook = ({ body, event, ...stub }: GithubWebhookOptions) =>
  githubWebhookHandler({} as Parameters<typeof githubWebhookHandler>[0]).pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, githubDelivery(body, event)),
    Effect.provide(
      Layer.mergeAll(
        stubLayer(stub),
        GithubWebhooks.Default,
        Layer.succeed(WorkspaceIntegrations, {
          reconcileWebhook: () => Effect.succeed({ reconciled: 0 }),
        } as never),
      ),
    ),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["GITHUB_WEBHOOK_SIGNING_SECRET", GITHUB_SECRET]])),
    ),
  );

describe("githubWebhook", () => {
  it.effect("queues a signed comment left on a pull request conversation", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      const result = yield* runGithubWebhook({
        body: issueCommentBody({
          ...githubIssue,
          pull_request: { html_url: githubIssue.html_url },
        }),
        integration: { organizationId: ORG_ID },
        scheduled,
      });

      expect(result).toStrictEqual({ status: "ok" });
      expect(scheduled.map((job) => job.jobId).sort()).toStrictEqual([
        "apply-connector-resource-signals",
        "extract-connector-memories",
      ]);
      expect(
        scheduled.find((job) => job.jobId === "extract-connector-memories")?.request.deduplication,
      ).toStrictEqual({
        id: "connector:github:pr:reintersect/reintersect#12:comment:555",
      });
    }),
  );

  it.effect("accepts a signed comment on a plain issue and queues only the record signals", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      const result = yield* runGithubWebhook({
        body: issueCommentBody(githubIssue),
        integration: { organizationId: ORG_ID },
        scheduled,
      });

      expect(result).toStrictEqual({ status: "ok" });
      expect(scheduled.map((job) => job.jobId)).toStrictEqual(["apply-connector-resource-signals"]);
    }),
  );
});

const workflowRunPayload = {
  action: "completed",
  installation: { id: Number(INSTALLATION_ID) },
  repository: githubPayload.repository,
  workflow: { id: 42, name: "CI" },
  workflow_run: { id: 990, run_attempt: 2, workflow_id: 42 },
};

describe("scheduleGithubConnectorSignals", () => {
  it.effect("queues one signals job per delivery under the delivery id", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      yield* scheduleGithubConnectorSignals({
        deliveryId: "delivery-1",
        event: "pull_request",
        payload: githubPayload,
      }).pipe(Effect.provide(stubLayer({ integration: { organizationId: ORG_ID }, scheduled })));

      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.jobId).toBe("apply-connector-resource-signals");
      expect(scheduled[0]?.request.payload).toStrictEqual({
        organizationId: ORG_ID,
        provider: "github",
        signals: [{ _tag: "refresh", externalRef: "github:pr:reintersect/reintersect#12" }],
      });
      expect(scheduled[0]?.request.deduplication).toStrictEqual({
        id: "apply-connector-resource-signals:github:delivery-1",
      });
      expect(scheduled[0]?.request.delay).toBeUndefined();
    }),
  );

  it.effect("throttles a check event's signals under one key for the same content", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      yield* Effect.forEach(
        [
          { deliveryId: "delivery-1", payload: workflowRunPayload },
          { deliveryId: "delivery-2", payload: workflowRunPayload },
          {
            deliveryId: "delivery-3",
            payload: { ...workflowRunPayload, workflow_run: { id: 991, workflow_id: 42 } },
          },
        ],
        ({ deliveryId, payload }) =>
          scheduleGithubConnectorSignals({ deliveryId, event: "workflow_run", payload }),
      ).pipe(Effect.provide(stubLayer({ integration: { organizationId: ORG_ID }, scheduled })));

      const [first, repeat, otherRun] = scheduled.map(({ request }) => request);

      expect(first?.payload).toStrictEqual({
        organizationId: ORG_ID,
        provider: "github",
        signals: [
          { _tag: "refresh", externalRef: "github:run:reintersect/reintersect:990:2" },
          { _tag: "refresh", externalRef: "github:run:reintersect/reintersect:990" },
          { _tag: "refresh", externalRef: "github:workflow:reintersect/reintersect:42" },
        ],
      });
      expect(first?.delay).toBe(10_000);
      expect(first?.deduplication).toStrictEqual({
        id: expect.stringMatching(
          /^apply-connector-resource-signals:github:org-connector:[0-9a-f]{64}$/u,
        ),
        ttl: 5000,
      });
      expect(repeat?.deduplication).toStrictEqual(first?.deduplication);
      expect(otherRun?.deduplication).not.toStrictEqual(first?.deduplication);
    }),
  );

  it.effect("looks up an installation's workspace once while it stays cached", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];
      const lookups: unknown[] = [];

      yield* Effect.forEach(["delivery-1", "delivery-2"], (deliveryId) =>
        scheduleGithubConnectorSignals({
          deliveryId,
          event: "workflow_run",
          payload: workflowRunPayload,
        }),
      ).pipe(
        Effect.provide(stubLayer({ integration: { organizationId: ORG_ID }, scheduled, lookups })),
      );

      expect(scheduled).toHaveLength(2);
      expect(lookups).toHaveLength(1);
    }),
  );

  it.effect("queues nothing without an owner, without signals or when the queue refuses", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];
      const owned = { integration: { organizationId: ORG_ID }, scheduled };

      yield* scheduleGithubConnectorSignals({
        deliveryId: "delivery-1",
        event: "workflow_run",
        payload: workflowRunPayload,
      }).pipe(Effect.provide(stubLayer({ integration: null, scheduled })));
      yield* scheduleGithubConnectorSignals({
        deliveryId: "delivery-1",
        event: "push",
        payload: workflowRunPayload,
      }).pipe(Effect.provide(stubLayer(owned)));
      yield* scheduleGithubConnectorSignals({
        deliveryId: "delivery-1",
        event: "workflow_run",
        payload: workflowRunPayload,
      }).pipe(Effect.provide(stubLayer({ ...owned, scheduleFails: true })));

      expect(scheduled).toStrictEqual([]);
    }),
  );

  it.effect("drops the deduplication id when GitHub sent no delivery header", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      yield* scheduleGithubConnectorSignals({
        deliveryId: null,
        event: "pull_request",
        payload: githubPayload,
      }).pipe(Effect.provide(stubLayer({ integration: { organizationId: ORG_ID }, scheduled })));

      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.request.deduplication).toBeUndefined();
    }),
  );
});

describe("scheduleLinearConnectorSignals", () => {
  it.effect("queues the signals a Linear delivery names under its webhook id", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      yield* scheduleLinearConnectorSignals(linearPayload).pipe(
        Effect.provide(stubLayer({ integration: { organizationId: ORG_ID }, scheduled })),
      );

      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.jobId).toBe("apply-connector-resource-signals");
      expect(scheduled[0]?.request.payload).toStrictEqual({
        organizationId: ORG_ID,
        provider: "linear",
        signals: [{ _tag: "refresh", externalRef: "linear:issue:ABC-123" }],
      });
      expect(scheduled[0]?.request.deduplication).toStrictEqual({
        id: "apply-connector-resource-signals:linear:hook_1:1789000000000",
      });
    }),
  );
});

describe("githubWebhook signal dispatch", () => {
  it.effect("accepts an event that carries no memory and still queues its signals", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      const result = yield* runGithubWebhook({
        body: JSON.stringify(workflowRunPayload),
        event: "workflow_run",
        integration: { organizationId: ORG_ID },
        scheduled,
      });

      expect(result).toStrictEqual({ status: "ok" });
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.jobId).toBe("apply-connector-resource-signals");
    }),
  );

  it.effect("queues both a memory job and a signals job for a merged pull request", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      yield* runGithubWebhook({
        body: JSON.stringify(githubPayload),
        event: "pull_request",
        integration: { organizationId: ORG_ID },
        scheduled,
      });

      expect(scheduled.map(({ jobId }) => jobId)).toStrictEqual([
        "extract-connector-memories",
        "apply-connector-resource-signals",
      ]);
      expect(scheduled[1]?.request.payload).toStrictEqual({
        organizationId: ORG_ID,
        provider: "github",
        signals: [{ _tag: "refresh", externalRef: "github:pr:reintersect/reintersect#12" }],
      });
    }),
  );
});

const unmodelledPayload = (provider: "github" | "linear") =>
  new WebhookPayloadError({ provider, reason: "PayloadDidNotMatchSchema" });

const emptyDelivery = HttpServerRequest.fromWeb(
  new Request("https://api.reintersect.test/integrations/webhook", { method: "POST", body: "{}" }),
);

const reconcilingIntegrations = Layer.succeed(WorkspaceIntegrations, {
  reconcileWebhook: () => Effect.succeed({ reconciled: 0 }),
} as never);

const runLinearParseFailure = (error: WebhookPayloadError | WebhookSignatureError) =>
  linearWebhookHandler({} as Parameters<typeof linearWebhookHandler>[0]).pipe(
    Effect.catchTag("HttpApiDecodeError", Effect.die),
    Effect.provideService(HttpServerRequest.HttpServerRequest, emptyDelivery),
    Effect.provide(
      Layer.mergeAll(
        Layer.succeed(LinearWebhooks, { parse: Effect.fail(error) } as never),
        reconcilingIntegrations,
        stubLayer({ integration: null, scheduled: [] }),
      ),
    ),
  );

const runGithubParseFailure = (error: WebhookPayloadError | WebhookSignatureError) =>
  githubWebhookHandler({} as Parameters<typeof githubWebhookHandler>[0]).pipe(
    Effect.catchTag("HttpApiDecodeError", Effect.die),
    Effect.provideService(HttpServerRequest.HttpServerRequest, emptyDelivery),
    Effect.provide(
      Layer.mergeAll(
        Layer.succeed(GithubWebhooks, { parse: Effect.fail(error) } as never),
        reconcilingIntegrations,
        stubLayer({ integration: null, scheduled: [] }),
      ),
    ),
  );

describe("unmodelled webhook payloads", () => {
  it.effect("accepts a Linear delivery whose shape this build does not model", () =>
    Effect.gen(function* () {
      const result = yield* runLinearParseFailure(unmodelledPayload("linear"));

      expect(result).toStrictEqual({ status: "ok" });
    }),
  );

  it.effect("accepts a GitHub delivery whose shape this build does not model", () =>
    Effect.gen(function* () {
      const result = yield* runGithubParseFailure(unmodelledPayload("github"));

      expect(result).toStrictEqual({ status: "ok" });
    }),
  );

  it.effect("still refuses a Linear delivery that is not signed", () =>
    Effect.gen(function* () {
      const error = yield* runLinearParseFailure(
        new WebhookSignatureError({ provider: "linear", reason: "SignatureMismatch" }),
      ).pipe(Effect.flip);

      expect(statusFor(error)).toBe(UNAUTHORIZED);
    }),
  );

  it.effect("still refuses a Linear body it could not read", () =>
    Effect.gen(function* () {
      const error = yield* runLinearParseFailure(
        new WebhookPayloadError({ provider: "linear", reason: "InvalidJson" }),
      ).pipe(Effect.flip);

      expect(statusFor(error)).toBe(BAD_REQUEST);
    }),
  );
});

const GRANOLA_EVENT = {
  event_id: "evt_01JB7Q",
  event_type: "note.generated",
  note_id: "note_01JB7Q",
  occurred_at: "2026-09-17T11:59:12.000Z",
};

const GRANOLA_BODY = JSON.stringify(GRANOLA_EVENT);

const NOTE_POINTER = {
  _tag: "granolaNotePointer",
  externalRef: "granola:note:note_01JB7Q",
  eventId: "evt_01JB7Q",
  noteId: "note_01JB7Q",
  eventType: "note.generated",
};

const DEDUPLICATION = { id: "connector:granola:note:note_01JB7Q:evt_01JB7Q" };

const GRANOLA_INTEGRATION = {
  id: INTEGRATION_ID,
  organizationId: ORG_ID,
  provider: "Granola",
  status: "Active",
  metadata: { granola: { webhookRegistered: true, webhookReason: null, lastDeliveryAt: null } },
  granolaProviderSpecifics: {
    accessToken: "grn_workspace_key",
    webhookId: "whe_01JB7Q",
    webhookSecret: WEBHOOK_SECRET,
    lastDeliveryAt: null,
    pollCursorAt: null,
    revokedAt: null,
  },
};

const signatureFor = (body: string, key = SIGNING_KEY) =>
  `v1,${createHmac("sha256", key).update(`${WEBHOOK_ID}.${TIMESTAMP}.${body}`).digest("base64")}`;

const granolaDelivery = (body: string, signature: string) =>
  HttpServerRequest.fromWeb(
    new Request(`https://api.reintersect.test/integrations/granola/webhook/${INTEGRATION_ID}`, {
      method: "POST",
      headers: {
        "webhook-id": WEBHOOK_ID,
        "webhook-timestamp": TIMESTAMP,
        "webhook-signature": signature,
      },
      body,
    }),
  );

const statusFor = (error: WebhookPayloadError | WebhookSignatureError) =>
  HttpApiSchema.getStatusError(
    error._tag === "WebhookSignatureError" ? WebhookSignatureError : WebhookPayloadError,
  );

interface GranolaWebhookOptions extends StubOptions {
  readonly body: string;
  readonly signature: string;
}

const runGranolaWebhook = ({ body, signature, ...stub }: GranolaWebhookOptions) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    return yield* granolaWebhookHandler({ path: { integrationId: INTEGRATION_ID } } as Parameters<
      typeof granolaWebhookHandler
    >[0]);
  }).pipe(
    Effect.catchTag("HttpApiDecodeError", Effect.die),
    Effect.provideService(HttpServerRequest.HttpServerRequest, granolaDelivery(body, signature)),
    Effect.provide(stubLayer(stub)),
  );

describe("granolaWebhook", () => {
  it.effect("refuses a delivery it cannot resolve to an active Granola integration", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      const error = yield* runGranolaWebhook({
        body: GRANOLA_BODY,
        signature: signatureFor(GRANOLA_BODY),
        integration: null,
        scheduled,
      }).pipe(Effect.flip);

      expect(statusFor(error)).toBe(UNAUTHORIZED);
      expect(error.reason).toBe("UnknownIntegration");
      expect(scheduled).toStrictEqual([]);
    }),
  );

  it.effect("queues the note behind a signed delivery and stamps the integration", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];
      const updates: UpdateCall[] = [];

      const result = yield* runGranolaWebhook({
        body: GRANOLA_BODY,
        signature: signatureFor(GRANOLA_BODY),
        integration: GRANOLA_INTEGRATION,
        scheduled,
        updates,
      });

      expect(result).toStrictEqual({ status: "ok" });
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]?.jobId).toBe("extract-connector-memories");
      expect(scheduled[0]?.request.payload).toStrictEqual({
        organizationId: ORG_ID,
        event: NOTE_POINTER,
      });
      expect(scheduled[0]?.request.deduplication).toStrictEqual(DEDUPLICATION);
      expect(updates[0]?.where.id).toBe(INTEGRATION_ID);
      expect(updates[0]?.data.granolaProviderSpecifics).toStrictEqual({
        update: { lastDeliveryAt: DELIVERED_AT },
      });
      expect(updates[0]?.data.metadata).toStrictEqual({
        granola: {
          webhookRegistered: true,
          webhookReason: null,
          lastDeliveryAt: DELIVERED_AT.toISOString(),
        },
      });
    }),
  );

  it.effect("verifies a delivery against a sealed signing secret", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];
      const granolaProviderSpecifics = yield* sealIntegrationSecrets(
        { tier: "workspace", ownerId: ORG_ID, provider: "Granola" },
        GRANOLA_INTEGRATION.granolaProviderSpecifics,
      ).pipe(Effect.provide(AppSecretsEncryptionTestLayer));

      const result = yield* runGranolaWebhook({
        body: GRANOLA_BODY,
        signature: signatureFor(GRANOLA_BODY),
        integration: { ...GRANOLA_INTEGRATION, granolaProviderSpecifics },
        scheduled,
      });

      expect(isSealedSecret(granolaProviderSpecifics.webhookSecret)).toBe(true);
      expect(result).toStrictEqual({ status: "ok" });
      expect(scheduled).toHaveLength(1);
    }),
  );

  it.effect("refuses a delivery signed with another secret", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];

      const error = yield* runGranolaWebhook({
        body: GRANOLA_BODY,
        signature: signatureFor(GRANOLA_BODY, Buffer.from("rotated-away")),
        integration: GRANOLA_INTEGRATION,
        scheduled,
      }).pipe(Effect.flip);

      expect(statusFor(error)).toBe(UNAUTHORIZED);
      expect(error.reason).toBe("SignatureMismatch");
      expect(scheduled).toStrictEqual([]);
    }),
  );

  it.effect("refuses a signed payload whose shape it does not model", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];
      const body = JSON.stringify({ event_id: "evt_01JB7Q", event_type: "note.summarised" });

      const error = yield* runGranolaWebhook({
        body,
        signature: signatureFor(body),
        integration: GRANOLA_INTEGRATION,
        scheduled,
      }).pipe(Effect.flip);

      expect(statusFor(error)).toBe(BAD_REQUEST);
      expect(error.reason).toBe("PayloadDidNotMatchSchema");
      expect(scheduled).toStrictEqual([]);
    }),
  );

  it.effect("still accepts a delivery the queue could not take", () =>
    Effect.gen(function* () {
      const scheduled: ScheduledJob[] = [];
      const updates: UpdateCall[] = [];

      const result = yield* runGranolaWebhook({
        body: GRANOLA_BODY,
        signature: signatureFor(GRANOLA_BODY),
        integration: GRANOLA_INTEGRATION,
        scheduled,
        scheduleFails: true,
        updates,
      });

      expect(result).toStrictEqual({ status: "ok" });
      expect(scheduled).toStrictEqual([]);
      expect(updates).toStrictEqual([]);
    }),
  );
});

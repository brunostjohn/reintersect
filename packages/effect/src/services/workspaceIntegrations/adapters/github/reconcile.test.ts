import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Ref } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { Composio } from "#services/composio/index";
import { reconcileGithubWebhook } from "#services/workspaceIntegrations/adapters/github/reconcile";

const CONVERSATION = {
  id: "conv_merge",
  memberId: "mbr_merge",
  organizationId: "org_merge",
  member: { userId: "usr_merge" },
};

const REPOSITORY_ROW = { id: "coding_repo_row", sandbox: { conversation: CONVERSATION } };
const CONFIGURATION_ROW = { id: "config_pr_row", sandbox: { conversation: CONVERSATION } };

const MERGED_PAYLOAD = {
  action: "closed",
  number: 42,
  pull_request: {
    number: 42,
    state: "closed",
    merged: true,
    draft: false,
    title: "Ship the coding transcript fixes",
    html_url: "https://github.com/reintersect/app/pull/42",
    head: { ref: "reintersect/agent-9f3c", sha: "4d0f1a9" },
    base: { ref: "dev" },
    merged_at: "2026-09-02T10:15:00Z",
    merged_by: { login: "brunostjohn" },
  },
  repository: {
    id: 843_211,
    name: "app",
    full_name: "reintersect/app",
    owner: { login: "reintersect" },
    private: true,
  },
  sender: { login: "brunostjohn" },
  installation: { id: 4_595_092 },
};

interface CapturedEvent {
  readonly event: string;
  readonly properties: Record<string, unknown>;
  readonly subject: unknown;
}

interface AttributionRow {
  readonly id: string;
  readonly sandbox: { readonly conversation: typeof CONVERSATION };
}

interface FindArgs {
  readonly where: { readonly githubRepositoryId: string; readonly pullRequestNumber: number };
}

interface UpdateArgs {
  readonly where: { readonly id: string; readonly pullRequestState: { readonly not: string } };
  readonly data: { readonly pullRequestState: string };
}

interface FixtureOptions {
  readonly repositoryRow: AttributionRow | null;
  readonly configurationRow: AttributionRow | null;
}

const makeFixture = ({ repositoryRow, configurationRow }: FixtureOptions) =>
  Effect.gen(function* () {
    const state = yield* Ref.make<string | null>("draft");
    const captured: Array<CapturedEvent> = [];
    const lookups: Array<FindArgs["where"]> = [];
    const updates: Array<string> = [];

    const stamp = (table: string) => (args: UpdateArgs) =>
      Ref.modify(state, (current) =>
        current === args.where.pullRequestState.not
          ? [{ count: 0 }, current]
          : [{ count: 1 }, args.data.pullRequestState],
      ).pipe(
        Effect.tap((result) =>
          Effect.sync(() => {
            if (result.count > 0) updates.push(`${table}:${args.where.id}`);
          }),
        ),
      );

    const find = (row: AttributionRow | null) => (args: FindArgs) =>
      Effect.sync(() => {
        lookups.push(args.where);

        return row;
      });

    const layer = Layer.mergeAll(
      Layer.succeed(PrismaService, {
        memberAgentConversationCodingRepository: {
          findFirst: find(repositoryRow),
          updateMany: stamp("repository"),
        },
        memberAgentConversationCodingConfigurationPullRequest: {
          findFirst: find(configurationRow),
          updateMany: stamp("configuration"),
        },
      } as unknown as PrismaService),
      Layer.succeed(Composio, {} as unknown as Composio),
      Layer.succeed(AnalyticsService, {
        forSubject: (subject: unknown) => ({
          capture: (event: string, properties: Record<string, unknown>) =>
            Effect.sync(() => {
              captured.push({ event, properties, subject });
            }),
          groupIdentify: () => Effect.void,
          identify: () => Effect.void,
        }),
      } as unknown as AnalyticsService),
    );

    return { captured, layer, lookups, state, updates };
  });

const deliver = (
  fixture: { readonly layer: Layer.Layer<AnalyticsService | Composio | PrismaService> },
  payload: unknown,
) => reconcileGithubWebhook({ event: "pull_request", payload }).pipe(Effect.provide(fixture.layer));

describe("reconcileGithubWebhook pull_request", () => {
  it.effect("records a merged agent pull request exactly once across a redelivery", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture({
        repositoryRow: REPOSITORY_ROW,
        configurationRow: null,
      });

      const first = yield* deliver(fixture, MERGED_PAYLOAD);

      expect(first).toStrictEqual({ reconciled: 1 });
      expect(yield* Ref.get(fixture.state)).toBe("merged");
      expect(fixture.updates).toStrictEqual(["repository:coding_repo_row"]);
      expect(fixture.lookups[0]).toStrictEqual({
        githubRepositoryId: "843211",
        pullRequestNumber: 42,
      });
      expect(fixture.captured).toStrictEqual([
        {
          event: "agent_coding_pull_request_merged",
          subject: { memberId: "mbr_merge", orgId: "org_merge", userId: "usr_merge" },
          properties: {
            conversation_id: "conv_merge",
            repository_id: "843211",
            repository_full_name: "reintersect/app",
            pull_request_number: 42,
            pull_request_url: "https://github.com/reintersect/app/pull/42",
            branch_name: "reintersect/agent-9f3c",
            $insert_id: "pr-merged-843211-42",
          },
        },
      ]);

      const second = yield* deliver(fixture, MERGED_PAYLOAD);

      expect(second).toStrictEqual({ reconciled: 0 });
      expect(fixture.updates).toHaveLength(1);
      expect(fixture.captured).toHaveLength(1);
    }),
  );

  it.effect("falls back to the configuration pull request table", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture({
        repositoryRow: null,
        configurationRow: CONFIGURATION_ROW,
      });

      const outcome = yield* deliver(fixture, MERGED_PAYLOAD);

      expect(outcome).toStrictEqual({ reconciled: 1 });
      expect(fixture.updates).toStrictEqual(["configuration:config_pr_row"]);
      expect(fixture.captured).toHaveLength(1);
    }),
  );

  it.effect("ignores a pull request nobody in the workspace owns", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture({ repositoryRow: null, configurationRow: null });

      const outcome = yield* deliver(fixture, MERGED_PAYLOAD);

      expect(outcome).toStrictEqual({ reconciled: 0 });
      expect(fixture.updates).toStrictEqual([]);
      expect(fixture.captured).toStrictEqual([]);
    }),
  );

  it.effect("ignores a closed pull request that was never merged", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture({
        repositoryRow: REPOSITORY_ROW,
        configurationRow: null,
      });

      const outcome = yield* deliver(fixture, {
        ...MERGED_PAYLOAD,
        pull_request: { ...MERGED_PAYLOAD.pull_request, merged: false },
      });

      expect(outcome).toStrictEqual({ reconciled: 0 });
      expect(fixture.lookups).toStrictEqual([]);
      expect(fixture.captured).toStrictEqual([]);
    }),
  );

  it.effect("ignores every pull request action other than the close that merged it", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture({
        repositoryRow: REPOSITORY_ROW,
        configurationRow: null,
      });

      const outcome = yield* deliver(fixture, { ...MERGED_PAYLOAD, action: "ready_for_review" });

      expect(outcome).toStrictEqual({ reconciled: 0 });
      expect(fixture.lookups).toStrictEqual([]);
      expect(fixture.captured).toStrictEqual([]);
    }),
  );

  it.effect("ignores a payload that does not look like a pull request event", () =>
    Effect.gen(function* () {
      const fixture = yield* makeFixture({
        repositoryRow: REPOSITORY_ROW,
        configurationRow: null,
      });

      const outcome = yield* deliver(fixture, { action: "closed" });

      expect(outcome).toStrictEqual({ reconciled: 0 });
      expect(fixture.lookups).toStrictEqual([]);
      expect(fixture.captured).toStrictEqual([]);
    }),
  );
});

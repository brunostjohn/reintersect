import type { UIMessageStreamWriter } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import {
  CodingCommitRejectedError,
  CodingEnvironmentUnavailableError,
  CodingPublishFailedError,
} from "#ai/tools/coding/errors";
import { CodingWorkspace } from "#services/codingWorkspace";
import { assertHarnessRepositoriesPublished } from "./harnessExecute";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const PROVIDER = ModelProvider.AnthropicClaudeCode;

const collectingWriter = (written: Array<unknown>) =>
  ({
    write: (chunk: unknown) => {
      written.push(chunk);
    },
    merge: () => undefined,
    onError: undefined,
  }) as unknown as UIMessageStreamWriter<AgentUIMessage>;

const PUBLISHED = {
  repository: "acme/widget",
  number: 42,
  url: "https://github.com/acme/widget/pull/42",
  status: "created",
  committed: true,
} as const;

interface WorkspaceOptions {
  readonly publish?: Effect.Effect<ReadonlyArray<typeof PUBLISHED>, CodingPublishFailedError>;
  readonly assert?: Effect.Effect<
    void,
    CodingCommitRejectedError | CodingEnvironmentUnavailableError
  >;
}

const workspaceLayer = (calls: Array<string>, options: WorkspaceOptions = {}) =>
  Layer.mergeAll(
    Layer.succeed(CodingWorkspace, {
      publishOpenedRepositories: () =>
        Effect.sync(() => calls.push("publish opened")).pipe(
          Effect.zipRight(options.publish ?? Effect.succeed([PUBLISHED])),
        ),
      assertOpenedRepositoriesPublished: () =>
        Effect.sync(() => calls.push("assert opened")).pipe(
          Effect.zipRight(options.assert ?? Effect.void),
        ),
      assertTouchedRepositoriesPublished: () =>
        Effect.sync(() => calls.push("assert touched")).pipe(
          Effect.zipRight(options.assert ?? Effect.void),
        ),
    } as unknown as CodingWorkspace),
    Layer.mock(S3Service, { _tag: S3Service.key, agentAttachmentsBucket: "agent-attachments" }),
  );

describe("assertHarnessRepositoriesPublished", () => {
  it.scoped(
    "publishes every opened repository an execute turn left unpublished, with a note",
    () => {
      const calls: Array<string> = [];
      const written: Array<unknown> = [];

      return Effect.gen(function* () {
        const published = yield* assertHarnessRepositoriesPublished({
          user: USER,
          coding: { conversationId: "conversation-1", autoPublish: true },
          writer: collectingWriter(written),
          provider: PROVIDER,
        });

        expect(published).toStrictEqual([PUBLISHED]);
        expect(calls).toStrictEqual(["publish opened", "assert opened"]);
        expect(written).toStrictEqual([
          {
            type: "data-agentError",
            id: "agent-error-published-1",
            data: {
              kind: "draft-published",
              phase: "recovered",
              provider: PROVIDER,
              title: "Opened draft PR #42 in acme/widget with the unpublished work",
              retryable: false,
            },
          },
        ]);
      }).pipe(Effect.provide(workspaceLayer(calls)));
    },
  );

  it.scoped("only checks what a chat turn's tools touched", () => {
    const calls: Array<string> = [];
    const written: Array<unknown> = [];

    return Effect.gen(function* () {
      const published = yield* assertHarnessRepositoriesPublished({
        user: USER,
        coding: { conversationId: "conversation-1" },
        writer: collectingWriter(written),
        provider: PROVIDER,
      });

      expect(published).toStrictEqual([]);
      expect(calls).toStrictEqual(["assert touched"]);
      expect(written).toStrictEqual([]);
    }).pipe(Effect.provide(workspaceLayer(calls)));
  });

  it.scoped("fails with a classified error instead of a defect when work stays unpublished", () => {
    const calls: Array<string> = [];

    return Effect.gen(function* () {
      const error = yield* assertHarnessRepositoriesPublished({
        user: USER,
        coding: { conversationId: "conversation-1" },
        writer: collectingWriter([]),
        provider: PROVIDER,
      }).pipe(Effect.flip);

      expect(error).toStrictEqual(
        new CodingPublishFailedError({
          reason: "unpublished",
          message: "Commit the changes and open a draft pull request before ending the turn.",
        }),
      );
    }).pipe(
      Effect.provide(
        workspaceLayer(calls, {
          assert: Effect.fail(
            new CodingCommitRejectedError({
              message: "Commit the changes and open a draft pull request before ending the turn.",
            }),
          ),
        }),
      ),
    );
  });

  it.scoped("keeps the reason when publishing itself fails", () => {
    const calls: Array<string> = [];
    const refused = new CodingPublishFailedError({
      reason: "moved",
      repository: "acme/widget",
      message: "Someone else pushed to the branch.",
    });

    return Effect.gen(function* () {
      const error = yield* assertHarnessRepositoriesPublished({
        user: USER,
        coding: { conversationId: "conversation-1", autoPublish: true },
        writer: collectingWriter([]),
        provider: PROVIDER,
      }).pipe(Effect.flip);

      expect(error).toStrictEqual(refused);
      expect(calls).toStrictEqual(["publish opened"]);
    }).pipe(Effect.provide(workspaceLayer(calls, { publish: Effect.fail(refused) })));
  });

  it.scoped(
    "names an environment that couldn't be checked instead of calling it unpublished",
    () => {
      const calls: Array<string> = [];

      return Effect.gen(function* () {
        const error = yield* assertHarnessRepositoriesPublished({
          user: USER,
          coding: { conversationId: "conversation-1", autoPublish: true },
          writer: collectingWriter([]),
          provider: PROVIDER,
        }).pipe(Effect.flip);

        expect(error).toStrictEqual(
          new CodingPublishFailedError({
            reason: "environment",
            message: "The coding environment couldn't read the repository's Git status.",
          }),
        );
      }).pipe(
        Effect.provide(
          workspaceLayer(calls, {
            publish: Effect.succeed([]),
            assert: Effect.fail(
              new CodingEnvironmentUnavailableError({
                message: "The coding environment couldn't read the repository's Git status.",
              }),
            ),
          }),
        ),
      );
    },
  );
});

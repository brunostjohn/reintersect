import type {
  ActionToolkitShape,
  Annotation,
  CliCapture,
  CliRunOptions,
  IssueComment,
  IssueCommentsShape,
  ReintersectCliShape,
  WorkflowContext,
} from "./types";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { Effect, Layer, Option } from "effect";
import { IssueCommentError, OidcTokenUnavailableError } from "./errors";
import { ActionToolkit, IssueComments, ReintersectCli } from "./services";

export const ID_TOKEN = "eyJhbGciOiJSUzI1NiJ9.eyJyZXBvIjoiYWNtZSJ9.c2lnbmF0dXJl";

export const DEPLOY_TOKEN = "reidep_secret_value";

export interface ToolkitRecord {
  readonly secrets: Array<string>;
  readonly outputs: Map<string, string>;
  readonly logs: Array<string>;
  readonly annotations: Array<{
    readonly level: "notice" | "warning" | "error";
    readonly message: string;
    readonly annotation: Annotation | undefined;
  }>;
  readonly failures: Array<string>;
  readonly audiences: Array<string>;
}

export interface FakeToolkitOptions {
  readonly context?: Partial<WorkflowContext>;
  readonly inputs?: Readonly<Record<string, string>>;
  readonly idToken?: Option.Option<string>;
}

const DEFAULT_INPUTS = {
  "app-id": "app_1",
  "working-directory": ".",
  preview: "auto",
  "base-url": "https://api.reintersect.com",
  comment: "true",
  "github-token": "ghs_token",
} as const;

const workflowContext = (overrides: Partial<WorkflowContext> = {}): WorkflowContext => ({
  eventName: "push",
  ref: "refs/heads/main",
  sha: "0123456789abcdef0123456789abcdef01234567",
  repository: "acme/release-gate",
  workspace: "/workspace",
  defaultBranch: Option.some("main"),
  pullRequest: Option.none(),
  ...overrides,
});

export const fakeToolkit = (options: FakeToolkitOptions = {}) => {
  const record: ToolkitRecord = {
    secrets: [],
    outputs: new Map(),
    logs: [],
    annotations: [],
    failures: [],
    audiences: [],
  };
  const inputs: Readonly<Record<string, string>> = { ...DEFAULT_INPUTS, ...options.inputs };
  const annotate =
    (level: "notice" | "warning" | "error") => (message: string, annotation?: Annotation) =>
      Effect.sync(() => void record.annotations.push({ level, message, annotation }));
  const toolkit: ActionToolkitShape = {
    context: workflowContext(options.context),
    input: (name) => Effect.succeed(inputs[name] ?? ""),
    idToken: (audience) =>
      Effect.sync(() => void record.audiences.push(audience)).pipe(
        Effect.zipRight(
          Option.match(options.idToken ?? Option.some(ID_TOKEN), {
            onNone: () =>
              Effect.fail(
                new OidcTokenUnavailableError({
                  detail: "Unable to get ACTIONS_ID_TOKEN_REQUEST_URL env variable",
                }),
              ),
            onSome: Effect.succeed,
          }),
        ),
      ),
    setSecret: (value) => Effect.sync(() => void record.secrets.push(value)),
    setOutput: (name, value) => Effect.sync(() => void record.outputs.set(name, value)),
    info: (message) => Effect.sync(() => void record.logs.push(message)),
    notice: annotate("notice"),
    warning: annotate("warning"),
    error: annotate("error"),
    fail: (message) => Effect.sync(() => void record.failures.push(message)),
    group: (_name, effect) => effect,
  };

  return { record, layer: Layer.succeed(ActionToolkit, toolkit) };
};

export interface FakeCliResult {
  readonly exitCode: number;
  readonly stdout?: string;
}

export type FakeCliScript = (options: CliRunOptions) => FakeCliResult;

export const fakeCli = (script: FakeCliScript) => {
  const runs: Array<CliRunOptions> = [];
  const respond = (options: CliRunOptions) =>
    Effect.sync(() => {
      runs.push(options);

      return script(options);
    });
  const cli: ReintersectCliShape = {
    capture: (options) =>
      respond(options).pipe(
        Effect.map(({ exitCode, stdout }): CliCapture => ({ exitCode, stdout: stdout ?? "" })),
      ),
  };

  return { runs, layer: Layer.succeed(ReintersectCli, cli) };
};

export const deployedVersion = (overrides: Record<string, unknown> = {}) => ({
  id: "ver_9",
  number: 12,
  status: "preview",
  target: "preview",
  playgroundUrl: "https://app.reintersect.com/dev/app_1?version=ver_9",
  reconsentRequired: false,
  createdAt: "2026-10-05T10:00:00.000Z",
  ...overrides,
});

export const passingCli = (findings: ReadonlyArray<Record<string, unknown>> = []) =>
  fakeCli(({ args }) => {
    const [command] = args;

    if (command === "check") return { exitCode: 0, stdout: JSON.stringify({ findings }) };
    if (command === "deploy") {
      const target = args.includes("--preview") ? "preview" : "production";

      return {
        exitCode: 0,
        stdout: JSON.stringify({ version: deployedVersion({ target }) }),
      };
    }

    return { exitCode: 0 };
  });

export const fakeComments = (initial: ReadonlyArray<IssueComment> = [], failure?: string) => {
  const comments = new Map<number, IssueComment>(initial.map((comment) => [comment.id, comment]));
  const fail = Option.fromNullable(failure);
  const guard = <A>(effect: Effect.Effect<A>) =>
    Option.match(fail, {
      onNone: () => effect,
      onSome: (detail) => Effect.fail(new IssueCommentError({ detail })),
    });
  const service: IssueCommentsShape = {
    list: () => guard(Effect.sync(() => [...comments.values()])),
    create: ({ body }) =>
      guard(
        Effect.sync(() => {
          const comment = {
            id: comments.size + 100,
            body,
            url: "https://github.com/c/new",
            authorIsBot: true,
          };

          comments.set(comment.id, comment);

          return comment;
        }),
      ),
    update: ({ commentId, body }) =>
      guard(
        Effect.sync(() => {
          const comment = {
            id: commentId,
            body,
            url: `https://github.com/c/${commentId}`,
            authorIsBot: true,
          };

          comments.set(commentId, comment);

          return comment;
        }),
      ),
  };

  return { comments, layer: Layer.succeed(IssueComments, service) };
};

export interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly json: unknown;
}

export interface FakeResponse {
  readonly status: number;
  readonly body: unknown;
}

const textDecoder = new TextDecoder();

export const fakeHttp = (respond: (request: RecordedRequest, attempt: number) => FakeResponse) => {
  const requests: Array<RecordedRequest> = [];
  const client = HttpClient.make((request) =>
    Effect.sync(() => {
      const recorded = {
        method: request.method,
        url: request.url,
        json:
          request.body._tag === "Uint8Array"
            ? JSON.parse(textDecoder.decode(request.body.body))
            : undefined,
      };
      const { status, body } = respond(recorded, requests.length);

      requests.push(recorded);

      return HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(body), {
          status,
          headers: { "content-type": "application/json" },
        }),
      );
    }),
  );

  return { requests, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

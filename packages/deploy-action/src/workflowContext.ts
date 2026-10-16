import type { PullRequestContext, WorkflowContext } from "./types";
import { Option, Schema } from "effect";

const WebhookPayloadSchema = Schema.Struct({
  repository: Schema.optional(Schema.Struct({ default_branch: Schema.optional(Schema.String) })),
  pull_request: Schema.optional(
    Schema.Struct({
      number: Schema.Int,
      head: Schema.Struct({
        sha: Schema.String,
        repo: Schema.NullOr(Schema.Struct({ full_name: Schema.String })),
      }),
    }),
  ),
});

export interface RawWorkflowContext {
  readonly eventName: string;
  readonly ref: string;
  readonly sha: string;
  readonly repository: string;
  readonly workspace: string;
  readonly payload: unknown;
}

export const workflowContextOf = ({ payload, ...raw }: RawWorkflowContext) => {
  const decoded = Schema.decodeUnknownOption(WebhookPayloadSchema)(payload);

  return {
    ...raw,
    defaultBranch: decoded.pipe(
      Option.flatMapNullable(({ repository }) => repository?.default_branch),
    ),
    pullRequest: decoded.pipe(
      Option.flatMapNullable(({ pull_request }) => pull_request),
      Option.map(
        ({ number, head }): PullRequestContext => ({
          number,
          headSha: head.sha,
          headRepository: Option.map(Option.fromNullable(head.repo), ({ full_name }) => full_name),
        }),
      ),
    ),
  } satisfies WorkflowContext;
};

import type { ConversationType, ModelProvider } from "@reintersect/database";
import type { CodingPublishFailedError } from "#ai/tools/coding/errors";
import type { AgentInternalFailureReason, AgentSessionStartReason } from "#ai/types";
import type { AgentErrorData } from "#exports/ai/index";
import type { AutoPublishedRepository } from "#services/codingWorkspaceAutoPublish";
import { m } from "@reintersect/copy/messages";
import { Match, Option } from "effect";
import { vendorName } from "#ai/agentError";

export const agentLabel = (agent: ConversationType) =>
  Match.value(agent).pipe(
    Match.when("claudeCode", () => "Claude Code"),
    Match.when("codex", () => "Codex"),
    Match.when("reintersect", () => "Reintersect"),
    Match.exhaustive,
  );

interface AgentCardOptions {
  readonly agent: ConversationType;
  readonly provider: ModelProvider;
}

export interface SessionStartAgentErrorOptions extends AgentCardOptions {
  readonly reason: AgentSessionStartReason;
}

const sessionStartDetail = ({ agent, provider, reason }: SessionStartAgentErrorOptions) =>
  Match.value(reason).pipe(
    Match.when("workspace", () => m.agents_errors_session_start_workspace()),
    Match.when("sign-in", () =>
      m.agents_errors_session_start_sign_in({ vendor: vendorName(provider) }),
    ),
    Match.when("disabled", () =>
      m.agents_errors_session_start_disabled({ agent: agentLabel(agent) }),
    ),
    Match.when("closed", () => m.agents_errors_session_start_closed()),
    Match.exhaustive,
  );

export const sessionStartAgentError = (options: SessionStartAgentErrorOptions): AgentErrorData => ({
  kind: "session-start",
  phase: "failed",
  provider: options.provider,
  title: m.agents_errors_session_start_title({ agent: agentLabel(options.agent) }),
  detail: sessionStartDetail(options),
  retryable: options.reason !== "disabled",
});

export const sessionUnrecoverableAgentError = ({
  agent,
  provider,
}: AgentCardOptions): AgentErrorData => ({
  kind: "session-unrecoverable",
  phase: "failed",
  provider,
  title: m.agents_errors_session_lost_title({ agent: agentLabel(agent) }),
  detail: m.agents_errors_session_lost_detail({ agent: agentLabel(agent) }),
  retryable: false,
});

export const streamFailedAgentError = (agent: ConversationType): AgentErrorData => ({
  kind: "stream-failed",
  phase: "failed",
  provider: null,
  title: m.agents_errors_stream_failed_title({ agent: agentLabel(agent) }),
  detail: m.agents_errors_stream_failed_detail(),
  retryable: true,
});

const internalDetail = (agent: string, reason: AgentInternalFailureReason) =>
  Match.value(reason).pipe(
    Match.when("interrupted", () => m.agents_errors_internal_interrupted()),
    Match.when("time-cap", () => m.agents_errors_internal_time_cap({ agent })),
    Match.when("nothing-to-send", () => m.agents_errors_internal_nothing_to_send({ agent })),
    Match.when("wrong-agent", () => m.agents_errors_internal_wrong_agent({ agent })),
    Match.exhaustive,
  );

export interface InternalAgentErrorOptions {
  readonly agent: ConversationType;
  readonly reason?: AgentInternalFailureReason;
}

export const internalAgentError = ({
  agent,
  reason,
}: InternalAgentErrorOptions): AgentErrorData => ({
  kind: "internal",
  phase: "failed",
  provider: null,
  title: m.agents_errors_internal_title({ agent: agentLabel(agent) }),
  ...(reason !== undefined && { detail: internalDetail(agentLabel(agent), reason) }),
  retryable: true,
});

type PublishFailure = Pick<CodingPublishFailedError, "reason" | "repository" | "file">;

const publishDetail = ({ reason, repository: named, file }: PublishFailure) => {
  const repository = named ?? m.agents_errors_publish_repository_fallback();

  return Match.value(reason).pipe(
    Match.when("unpublished", () => m.agents_errors_publish_unpublished({ repository })),
    Match.when("commands_running", () => m.agents_errors_publish_commands_running()),
    Match.when("commit_failed", () =>
      Option.match(Option.fromNullable(file), {
        onNone: () => m.agents_errors_publish_commit_failed({ repository }),
        onSome: (secret) => m.agents_errors_publish_secret_file({ file: secret, repository }),
      }),
    ),
    Match.when("moved", () => m.agents_errors_publish_moved({ repository })),
    Match.when("attribution", () => m.agents_errors_publish_attribution({ repository })),
    Match.when("protected", () => m.agents_errors_publish_protected({ repository })),
    Match.when("workflows", () => m.agents_errors_publish_workflows({ repository })),
    Match.when("rejected", () => m.agents_errors_publish_rejected({ repository })),
    Match.when("github", () => m.agents_errors_publish_github({ repository })),
    Match.when("environment", () => m.agents_errors_publish_environment({ repository })),
    Match.exhaustive,
  );
};

export interface PublishFailedAgentErrorOptions extends AgentCardOptions {
  readonly failure: PublishFailure;
}

export const publishFailedAgentError = ({
  agent,
  provider,
  failure,
}: PublishFailedAgentErrorOptions): AgentErrorData => ({
  kind: "publish-failed",
  phase: "failed",
  provider,
  title: m.agents_errors_publish_title({ agent: agentLabel(agent) }),
  detail: publishDetail(failure),
  retryable: false,
});

export interface DraftPublishedNoteOptions {
  readonly provider: ModelProvider;
  readonly published: AutoPublishedRepository;
}

const draftPublishedTitle = (published: AutoPublishedRepository) => {
  if (published.status === "initialCommit") {
    return m.agents_errors_first_commit_pushed({
      branch: published.branch,
      repository: published.repository,
    });
  }

  return published.status === "updated"
    ? m.agents_errors_draft_updated({ number: published.number, repository: published.repository })
    : m.agents_errors_draft_opened({ number: published.number, repository: published.repository });
};

export const draftPublishedNote = ({
  provider,
  published,
}: DraftPublishedNoteOptions): AgentErrorData => ({
  kind: "draft-published",
  phase: "recovered",
  provider,
  title: draftPublishedTitle(published),
  retryable: false,
});

export interface AccountSwitchNoteOptions {
  readonly provider: ModelProvider;
  readonly account: string;
}

export const accountSwitchNote = ({
  provider,
  account,
}: AccountSwitchNoteOptions): AgentErrorData => ({
  kind: "account-switched",
  phase: "recovered",
  provider,
  title: m.agents_account_switch_continued_on({ account }),
  retryable: false,
});

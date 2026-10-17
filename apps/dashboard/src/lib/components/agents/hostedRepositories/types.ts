import type {
  HostedRepositoryRefusal,
  HostedRepositoryToolPartType,
  TranscriptToolState,
} from "@reintersect/database/agentTranscript";
import type { PartActivity } from "$lib/components/agents/parts/activity";

export interface HostedRepositoryToolPart {
  readonly type: HostedRepositoryToolPartType;
  readonly toolCallId: string;
  readonly state: TranscriptToolState;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly preliminary?: boolean;
  readonly errorText?: string;
  readonly stopped?: boolean;
}

export interface HostedRepositoryGithubFix {
  readonly reason: string;
  readonly url: string | undefined;
}

export interface HostedRepositoryStep {
  readonly activity: PartActivity;
  readonly refusal: HostedRepositoryRefusal | undefined;
  readonly githubFix: HostedRepositoryGithubFix | undefined;
}

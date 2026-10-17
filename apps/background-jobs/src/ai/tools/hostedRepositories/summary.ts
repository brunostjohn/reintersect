import type {
  AppSourceRepository,
  HostedRepositoryProviderName,
  HostedRepositorySummary,
} from "@reintersect/database/agentTranscript";
import type { HostedRepositoryRecord } from "@reintersect/effect/services";
import { hostedRepositoryPageUrl } from "@reintersect/effect/services";
import { Option } from "effect";

const PROVIDER_NAMES = {
  CodeStorage: "code_storage",
  GitHub: "github",
} as const satisfies Record<
  HostedRepositoryRecord["location"]["_tag"],
  HostedRepositoryProviderName
>;

export const hostedRepositoryProviderName = (repository: HostedRepositoryRecord) =>
  PROVIDER_NAMES[repository.location._tag];

export const hostedRepositorySummary = (
  repository: HostedRepositoryRecord,
): HostedRepositorySummary => ({
  repositoryId: repository.id,
  kind: repository.kind,
  name: repository.name,
  provider: hostedRepositoryProviderName(repository),
  url: hostedRepositoryPageUrl(repository.location),
  defaultBranch: repository.defaultBranch,
  headSha: Option.getOrNull(repository.headSha),
  lastPushedAt: Option.getOrNull(Option.map(repository.lastPushedAt, (at) => at.toISOString())),
  moving: repository.status === "Moving",
  appId: Option.getOrNull(Option.map(repository.linkedApp, ({ appId }) => appId)),
});

export const appSourceRepositorySummary = (
  repository: HostedRepositoryRecord,
): AppSourceRepository => ({
  repositoryId: repository.id,
  provider: hostedRepositoryProviderName(repository),
  url: hostedRepositoryPageUrl(repository.location),
  defaultBranch: repository.defaultBranch,
});

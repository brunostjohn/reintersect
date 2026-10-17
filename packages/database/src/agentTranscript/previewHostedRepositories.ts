import type { TranscriptToolPayload, TranscriptToolPayloadSource } from "#agentTranscript/types";
import { Schema } from "effect";
import {
  CloneHostedRepositoryOutput,
  CreateHostedRepositoryOutput,
  LinkAppRepositoryOutput,
  PullHostedRepositoryOutput,
  PushHostedRepositoryOutput,
} from "#agentTranscript/hostedRepositories";
import { OptionalText, PreviewCount, slimPayload } from "#agentTranscript/previewFields";

const HostedRepositoryInput = Schema.Struct({
  repositoryId: OptionalText,
  appId: OptionalText,
  kind: OptionalText,
  name: OptionalText,
  path: OptionalText,
});

const ListOutput = Schema.Struct({ repositories: PreviewCount, truncated: Schema.Boolean });

const input = Schema.decodeUnknownOption(HostedRepositoryInput);

export const HOSTED_REPOSITORY_PAYLOADS: Readonly<
  Record<string, (source: TranscriptToolPayloadSource) => TranscriptToolPayload>
> = {
  "tool-ListHostedRepositories": slimPayload(input, Schema.decodeUnknownOption(ListOutput)),
  "tool-CreateHostedRepository": slimPayload(
    input,
    Schema.decodeUnknownOption(CreateHostedRepositoryOutput),
  ),
  "tool-CloneHostedRepository": slimPayload(
    input,
    Schema.decodeUnknownOption(CloneHostedRepositoryOutput),
  ),
  "tool-PullHostedRepository": slimPayload(
    input,
    Schema.decodeUnknownOption(PullHostedRepositoryOutput),
  ),
  "tool-PushHostedRepository": slimPayload(
    input,
    Schema.decodeUnknownOption(PushHostedRepositoryOutput),
  ),
  "tool-LinkAppRepository": slimPayload(input, Schema.decodeUnknownOption(LinkAppRepositoryOutput)),
};

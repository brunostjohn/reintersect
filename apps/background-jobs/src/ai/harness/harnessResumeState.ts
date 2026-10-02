import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { HarnessAgentResumeSessionState } from "@ai-sdk/harness/agent";
import type { JSONObject, JSONValue } from "@ai-sdk/provider";
import type { HarnessJsonObject } from "@reintersect/database";
import { isSandboxCredentialPlaceholder } from "@ai-sdk/harness/utils";
import { Array, Option, Predicate, pipe, Record, Schema } from "effect";

const ResumeStateHeader = Schema.Struct({
  type: Schema.Literal("resume-session"),
  harnessId: Schema.String,
  specificationVersion: Schema.Literal("harness-v1"),
});

const ResumeSecrets = Schema.Struct({
  bridge: Schema.optional(Schema.Struct({ token: Schema.String })),
  sandboxCredentialEnvironment: Schema.optional(
    Schema.Record({ key: Schema.String, value: Schema.String }),
  ),
});

const ExactHeaderValue = Schema.Struct({ value: Schema.Struct({ exact: Schema.String }) });

const isJsonObject = (value: JSONValue): value is Readonly<JSONObject> => Predicate.isRecord(value);

export const withoutContinuation = ({
  type,
  harnessId,
  specificationVersion,
  data,
}: HarnessAgentResumeSessionState) => ({ type, harnessId, specificationVersion, data });

export const withoutBridge = (state: HarnessAgentResumeSessionState) => ({
  ...withoutContinuation(state),
  data: isJsonObject(state.data) ? Record.remove(state.data, "bridge") : state.data,
});

export const storedResumeState = (stored: HarnessJsonObject) =>
  Option.all({
    header: Schema.decodeUnknownOption(ResumeStateHeader)(stored),
    data: Record.get(stored, "data"),
  }).pipe(Option.map(({ header, data }) => ({ ...header, data })));

export const hasBridge = ({ data }: HarnessAgentResumeSessionState) =>
  isJsonObject(data) && Record.has(data, "bridge");

export const resumeSecrets = ({ data }: HarnessAgentResumeSessionState) =>
  Option.match(Schema.decodeUnknownOption(ResumeSecrets)(data), {
    onNone: () => [],
    onSome: ({ bridge, sandboxCredentialEnvironment = {} }) => [
      ...Array.fromNullable(bridge?.token),
      ...Record.values(sandboxCredentialEnvironment),
    ],
  });

export const credentialPlaceholders = (
  transformations: ReadonlyArray<HarnessV1RequestTransformation>,
) =>
  pipe(
    transformations,
    Array.flatMap(({ match }) => match.headers ?? []),
    Array.filterMap((matcher) => Schema.decodeUnknownOption(ExactHeaderValue)(matcher)),
    Array.flatMap(({ value }) => value.exact.split(/\s+/u)),
    Array.filter(isSandboxCredentialPlaceholder),
  );

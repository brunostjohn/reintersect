import { ReintersectCliCredentialSchema } from "@reintersect/api/apps";
import { Schema, Struct } from "effect";

const EpochMillisSchema = Schema.Number.pipe(Schema.int(), Schema.nonNegative());

const CliDeviceRecordSchema = Schema.Struct({
  userCodeHash: Schema.String,
  host: Schema.String,
  createdAt: EpochMillisSchema,
  expiresAt: EpochMillisSchema,
});
export type CliDeviceRecord = typeof CliDeviceRecordSchema.Type;

export const CliDeviceRecordJson = Schema.parseJson(CliDeviceRecordSchema);

const CliDevicePollSchema = Schema.Struct({
  lastPolledAt: EpochMillisSchema,
  interval: Schema.Int,
});
export type CliDevicePoll = typeof CliDevicePollSchema.Type;

export const CliDevicePollJson = Schema.parseJson(CliDevicePollSchema);

const CliApprovedCredentialSchema = Schema.Struct({
  ...Struct.omit(ReintersectCliCredentialSchema.fields, "apiKey"),
  sealedApiKey: Schema.String,
  apiKeyId: Schema.String,
  userId: Schema.String,
});
export type CliApprovedCredential = typeof CliApprovedCredentialSchema.Type;

const CliDeviceDecisionSchema = Schema.Union(
  Schema.TaggedStruct("Approving", {}),
  Schema.TaggedStruct("Approved", { credential: CliApprovedCredentialSchema }),
  Schema.TaggedStruct("Denied", {}),
);
export type CliDeviceDecision = typeof CliDeviceDecisionSchema.Type;

export const CliDeviceDecisionJson = Schema.parseJson(CliDeviceDecisionSchema);

export const CliUserCodePayload = Schema.Struct({
  userCode: Schema.String.pipe(Schema.maxLength(32)),
});

export const CliDeviceRequestSchema = Schema.Struct({
  userCode: Schema.String,
  host: Schema.String,
  requestedAt: Schema.Date,
  expiresAt: Schema.Date,
  workspaceName: Schema.String,
});

export const CliDeviceApprovedSchema = Schema.Struct({ host: Schema.String });

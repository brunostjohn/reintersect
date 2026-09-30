import { Schema } from "effect";

export const SetupFlowKindSchema = Schema.Literal("Paste", "Device");

export type SetupFlowKind = Schema.Schema.Type<typeof SetupFlowKindSchema>;

export const PasteCallbackSchema = Schema.Literal("ProviderPage", "DeadLoopback");

export type PasteCallback = Schema.Schema.Type<typeof PasteCallbackSchema>;

export const PasteSetupFlowSchema = Schema.TaggedStruct("Paste", {
  authoriseUrl: Schema.String,
  callback: PasteCallbackSchema,
});

export const DeviceSetupFlowSchema = Schema.TaggedStruct("Device", {
  userCode: Schema.String,
  verificationUrl: Schema.String,
  intervalSeconds: Schema.Number,
  expiresAt: Schema.Number,
});

export const SetupFlowSchema = Schema.Union(PasteSetupFlowSchema, DeviceSetupFlowSchema);

export type PasteSetupFlow = Schema.Schema.Type<typeof PasteSetupFlowSchema>;
export type DeviceSetupFlow = Schema.Schema.Type<typeof DeviceSetupFlowSchema>;
export type SetupFlow = Schema.Schema.Type<typeof SetupFlowSchema>;

export const ConnectOutcomeSchema = Schema.Literal("Added", "Updated");

export type ConnectOutcome = Schema.Schema.Type<typeof ConnectOutcomeSchema>;

export const CompletedOauthSchema = Schema.Struct({
  email: Schema.Option(Schema.String),
  outcome: ConnectOutcomeSchema,
});

export type CompletedOauth = Schema.Schema.Type<typeof CompletedOauthSchema>;

export const DeviceAuthProgressSchema = Schema.Union(
  Schema.TaggedStruct("Pending", {}),
  Schema.TaggedStruct("Authorized", {
    email: Schema.Option(Schema.String),
    outcome: ConnectOutcomeSchema,
  }),
  Schema.TaggedStruct("Expired", {}),
);

export type DeviceAuthProgress = Schema.Schema.Type<typeof DeviceAuthProgressSchema>;

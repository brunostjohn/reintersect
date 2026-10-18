import type { HarnessJsonObject, HarnessToolSpecsPayload } from "@reintersect/database";
import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { Option } from "effect";
import { Schema } from "effect";

export const HARNESS_BACKUP_MAX_BYTES = 256 * 1024 * 1024;

export interface CreateHarnessSessionOptions {
  readonly conversationId: string;
  readonly instructions: string;
  readonly toolSpecs: HarnessToolSpecsPayload;
}

export interface SaveHarnessResumeStateOptions {
  readonly conversationId: string;
  readonly resumeState: Option.Option<HarnessJsonObject>;
}

export interface AdvanceHarnessCursorOptions {
  readonly conversationId: string;
  readonly deliveredThrough: string;
}

export interface RecordHarnessContextDigestOptions {
  readonly conversationId: string;
  readonly contextDigest: string;
}

export interface RecordHarnessToolSpecsOptions {
  readonly conversationId: string;
  readonly toolSpecs: HarnessToolSpecsPayload;
}

export interface RecordHarnessBackupOptions {
  readonly conversationId: string;
  readonly backupKey: string;
  readonly backupAt: Date;
}

export interface IssueHarnessRecallTokenOptions {
  readonly conversationId: string;
  readonly memberId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
}

export interface BackupHarnessSessionOptions {
  readonly conversationId: string;
  readonly organizationId: string;
  readonly kind: HarnessKind;
}

export interface RestoreHarnessSessionOptions {
  readonly conversationId: string;
  readonly sandbox: VercelSandboxInstance;
  readonly kind: HarnessKind;
  readonly harnessSessionId: string;
}

export class HarnessSessionBackupError extends Schema.TaggedError<HarnessSessionBackupError>()(
  "HarnessSessionBackupError",
  { message: Schema.String },
) {}

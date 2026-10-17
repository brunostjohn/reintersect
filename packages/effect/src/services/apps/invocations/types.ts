import type {
  ReintersectAppCommandOptionValueSchema,
  ReintersectAppInvocationAnswerSchema,
  ReintersectAppInvocationSurfaceSchema,
  ReintersectAppManifestCommandSchema,
  ReintersectAppMessageActionContextSchema,
} from "@reintersect/api/apps";
import type { AppInvocationRejectionReason } from "./errors";

export type AppCommandDeclaration = typeof ReintersectAppManifestCommandSchema.Type;

export type AppCommandOptionDeclaration = AppCommandDeclaration["options"][number];

export type AppCommandOptionValue = typeof ReintersectAppCommandOptionValueSchema.Type;

export type AppCommandOptionValues = Readonly<Record<string, AppCommandOptionValue>>;

export type AppInvocationAnswer = typeof ReintersectAppInvocationAnswerSchema.Type;

export type AppInvocationSurface = typeof ReintersectAppInvocationSurfaceSchema.Type;

export type AppMessageActionContextLevel = typeof ReintersectAppMessageActionContextSchema.Type;

export type AppInvocationRejection = typeof AppInvocationRejectionReason.Type;

export interface AppMessageActionDeclaration {
  readonly id: string;
  readonly label: string;
  readonly context: AppMessageActionContextLevel;
}

export interface ResolvedCommandOptions {
  readonly values: AppCommandOptionValues;
  readonly summary: string | null;
}

export interface ResolveCommandOptionsOptions {
  readonly command: AppCommandDeclaration;
  readonly submitted: AppCommandOptionValues;
  readonly organizationId: string;
  readonly invokerMemberId: string;
}

export interface MintedAppInvocationToken {
  readonly token: string;
  readonly tokenHash: string;
}

export interface AppInvocationPlacementColumns {
  readonly teamId: string | null;
  readonly partnerMemberId: string | null;
}

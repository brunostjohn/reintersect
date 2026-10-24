import { Schema } from "effect";

export const MODEL_SHARE_RESERVE_PERCENTS = [25, 50, 75] as const;

export const ModelShareReserveSchema = Schema.Literal(...MODEL_SHARE_RESERVE_PERCENTS);

export type ModelShareReserve = typeof ModelShareReserveSchema.Type;

export const DEFAULT_MODEL_SHARE_RESERVE = 50;

export const WORKSPACE_MODEL_ACCOUNT_LIMIT = 10;

export const ModelAccountOwnerKindSchema = Schema.Literal("workspace", "shared", "member");

export type ModelAccountOwnerKind = typeof ModelAccountOwnerKindSchema.Type;

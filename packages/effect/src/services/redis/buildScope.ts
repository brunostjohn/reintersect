import { randomUUID } from "node:crypto";

declare const COMMIT_SHORT_SHA: string | undefined;

export const BUILD_IDENTITY =
  (typeof process !== "undefined" ? process.env.RAILWAY_GIT_COMMIT_SHA : undefined) ??
  (typeof COMMIT_SHORT_SHA !== "undefined" ? COMMIT_SHORT_SHA : undefined) ??
  randomUUID();

export const buildScopedKey = (prefix: string) => `${prefix}::${BUILD_IDENTITY}`;

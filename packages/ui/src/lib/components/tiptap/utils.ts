import type { Extensions } from "@tiptap/core";
import type { UploadReturnType } from "./image/utils";
import { randomId } from "./image/utils";

export const appendIf = (condition: boolean, ...args: Extensions) => {
  if (condition) {
    return args;
  }
  return [];
};

type Invariant = (condition: unknown, message?: string) => asserts condition;

export const invariant: Invariant = (condition: unknown, msg?: string) => {
  if (!condition) {
    throw new Error(msg);
  }
};

export const runIfFn = <T>(value: T | ((...args: unknown[]) => T), ...args: unknown[]): T =>
  typeof value === "function" ? (value as (...args: unknown[]) => T)(...args) : value;

export const normalizeUploadResponse = (res: UploadReturnType) => ({
  src: typeof res === "string" ? res : res.src,
  id: typeof res === "string" ? randomId() : res.id,
});

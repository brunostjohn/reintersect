import type { Sandbox as SdkSandbox } from "@vercel/sandbox";
import type {
  VercelSandboxDeleteFileOptions,
  VercelSandboxReadFileOptions,
  VercelSandboxWriteFileOptions,
} from "./types";
import { Buffer } from "node:buffer";
import { Effect, Ref } from "effect";
import { vercelSandboxSdkEffect } from "./sdk";

export const vercelSandboxFiles = (sandboxRef: Ref.Ref<SdkSandbox>) => ({
  readFile: Effect.fn("vercelSandbox.instance.readFile")(
    ({ path: filePath }: VercelSandboxReadFileOptions) =>
      Ref.get(sandboxRef).pipe(
        Effect.flatMap((sandbox) =>
          vercelSandboxSdkEffect({
            operation: "filesystem.read",
            resourceId: sandbox.name,
            try: (signal) => sandbox.fs.readFile(filePath, { encoding: "utf8", signal }),
          }),
        ),
      ),
  ),
  readBinaryFile: Effect.fn("vercelSandbox.instance.readBinaryFile")(
    ({ path: filePath }: VercelSandboxReadFileOptions) =>
      Ref.get(sandboxRef).pipe(
        Effect.flatMap((sandbox) =>
          vercelSandboxSdkEffect({
            operation: "filesystem.read",
            resourceId: sandbox.name,
            try: (signal) => sandbox.fs.readFile(filePath, { encoding: null, signal }),
          }),
        ),
      ),
  ),
  writeFile: Effect.fn("vercelSandbox.instance.writeFile")(
    ({ content, mode, path: filePath }: VercelSandboxWriteFileOptions) =>
      Ref.get(sandboxRef).pipe(
        Effect.flatMap((sandbox) =>
          vercelSandboxSdkEffect({
            operation: "filesystem.write",
            resourceId: sandbox.name,
            try: async (signal) => {
              await sandbox.writeFiles([{ content: Buffer.from(content), mode, path: filePath }], {
                signal,
              });
            },
          }),
        ),
      ),
  ),
  writeFiles: Effect.fn("vercelSandbox.instance.writeFiles")(
    (files: ReadonlyArray<VercelSandboxWriteFileOptions>) =>
      Ref.get(sandboxRef).pipe(
        Effect.flatMap((sandbox) =>
          vercelSandboxSdkEffect({
            operation: "filesystem.write",
            resourceId: sandbox.name,
            try: async (signal) => {
              await sandbox.writeFiles(
                files.map(({ content, mode, path: filePath }) => ({
                  content: Buffer.from(content),
                  mode,
                  path: filePath,
                })),
                { signal },
              );
            },
          }),
        ),
      ),
  ),
  deleteFile: Effect.fn("vercelSandbox.instance.deleteFile")(
    ({ path: filePath, recursive = false }: VercelSandboxDeleteFileOptions) =>
      Ref.get(sandboxRef).pipe(
        Effect.flatMap((sandbox) =>
          vercelSandboxSdkEffect({
            operation: "filesystem.delete",
            resourceId: sandbox.name,
            try: (signal) => sandbox.fs.rm(filePath, { recursive, signal }),
          }),
        ),
      ),
  ),
});

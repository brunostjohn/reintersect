import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { HarnessSandboxUnavailableError } from "@reintersect/effect/errors";
import { Effect, Layer } from "effect";
import { CodingEnvironmentUnavailableError } from "#ai/tools/coding/errors";
import { CodingWorkspace } from "#services/codingWorkspace";
import { leasedSandboxFileReader } from "./harnessSandboxFiles";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const workspaceHolding = (bytes: Uint8Array, commands: Array<string>) =>
  Layer.succeed(CodingWorkspace, {
    sandbox: () =>
      Effect.succeed({
        wrapper: {
          executeCommand: ({ command }: { readonly command: string }) =>
            Effect.sync(() => {
              commands.push(command);

              return { stdout: `${Buffer.from(bytes).toString("base64")}\n` };
            }),
        },
      }),
  } as unknown as CodingWorkspace);

const read = (bytes: Uint8Array, commands: Array<string>) =>
  leasedSandboxFileReader({ conversationId: "conversation-1", user: USER }).pipe(
    Effect.flatMap((readFile) => readFile("/tmp/claude it's/tasks/b1.output", 4)),
    Effect.provide(workspaceHolding(bytes, commands)),
  );

describe("leasedSandboxFileReader", () => {
  it.scoped("reads from the byte offset with a quoted path", () =>
    Effect.gen(function* () {
      const commands: Array<string> = [];

      const slice = yield* read(Buffer.from("line one\nline two\n"), commands);

      expect(slice).toStrictEqual({ content: "line one\nline two\n", size: 18 });
      expect(commands).toStrictEqual([
        "tail -c +5 -- '/tmp/claude it'\"'\"'s/tasks/b1.output' 2>/dev/null | head -c 262144 | base64 -w 0",
      ]);
    }),
  );

  it.scoped("holds back a character cut in half so the next read starts on it", () =>
    Effect.gen(function* () {
      const euro = Buffer.from("cost €");
      const cut = euro.subarray(0, euro.length - 1);

      const slice = yield* read(cut, []);

      expect(slice).toStrictEqual({ content: "cost ", size: 5 });
    }),
  );

  it.scoped("reads nothing from an empty or missing file", () =>
    Effect.gen(function* () {
      expect(yield* read(new Uint8Array(), [])).toStrictEqual({ content: "", size: 0 });
    }),
  );

  it.scoped("reports a sandbox that cannot be reached as unavailable", () =>
    Effect.gen(function* () {
      const error = yield* leasedSandboxFileReader({
        conversationId: "conversation-1",
        user: USER,
      }).pipe(
        Effect.provide(
          Layer.succeed(CodingWorkspace, {
            sandbox: () => Effect.fail(new CodingEnvironmentUnavailableError({ message: "Gone." })),
          } as unknown as CodingWorkspace),
        ),
        Effect.flip,
      );

      expect(error).toStrictEqual(new HarnessSandboxUnavailableError({ message: "Gone." }));
    }),
  );
});

import { stderr, stdout } from "node:process";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";
import { redirectStdoutToStderr } from "#cli/stdoutRedirect";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("stdout redirect", () => {
  it.effect("sends stdout writes and console logs to stderr until the scope closes", () =>
    Effect.gen(function* () {
      const toStderr = vi.spyOn(stderr, "write").mockImplementation(() => true);
      const toError = vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined);
      const { write } = stdout;

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* redirectStdoutToStderr;

          stdout.write("from the app\n");
          globalThis.console.log("logged", 1);
          globalThis.console.info("noted");
        }),
      );

      expect(toStderr).toHaveBeenCalledWith("from the app\n");
      expect(toError.mock.calls).toStrictEqual([["logged", 1], ["noted"]]);
      expect(stdout.write).toBe(write);
    }),
  );
});

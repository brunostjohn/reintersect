import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { commandReads, unwrapShellCommand } from "./shellCommand.ts";

describe("unwrapShellCommand", () => {
  it.each([
    ["/bin/bash -lc 'cat spike-notes.md'", "cat spike-notes.md"],
    ["/bin/sh -lc 'uname -a && ls -la'", "uname -a && ls -la"],
    ["/bin/zsh -lc 'rg beta .'", "rg beta ."],
    [`/bin/bash -lc 'echo '\\''hi'\\'''`, "echo 'hi'"],
    [`/bin/bash -lc "echo \\"hi\\" \\$HOME"`, `echo "hi" $HOME`],
  ])("unwraps %j", (command, inner) => {
    expect(unwrapShellCommand(command)).toBe(inner);
  });

  it.each([
    ["uname -a && ls -la"],
    ["/bin/bash -c 'cat a.ts'"],
    ["/bin/bash -lc 'cat a.ts' && rm a.ts"],
    ["/bin/fish -lc 'cat a.ts'"],
  ])("leaves %j alone", (command) => {
    expect(unwrapShellCommand(command)).toBe(command);
  });
});

describe("commandReads", () => {
  it("parses the shell command when the harness reports no actions", () => {
    expect(commandReads({ command: "cat a.ts" }, "cat a.ts")).toStrictEqual(
      Option.some([{ kind: "read", path: "a.ts" }]),
    );
    expect(commandReads({ command: "pnpm test" }, "pnpm test")).toStrictEqual(Option.none());
  });

  it("trusts the actions Codex reports over the command text", () => {
    const input = {
      command: 'rg -n "type Token" src && ls src',
      commandActions: [
        { type: "search", command: 'rg -n "type Token" src', query: "type Token", path: "src" },
        { type: "listFiles", command: "ls src", path: "src" },
        { type: "read", command: "cat a.ts", name: "a.ts", path: null },
      ],
    };

    expect(commandReads(input, input.command)).toStrictEqual(
      Option.some([
        { kind: "search", query: "type Token", path: "src" },
        { kind: "list", path: "src" },
        { kind: "read", path: "a.ts" },
      ]),
    );
  });

  it("reads nothing when any reported action is not a read", () => {
    const input = {
      command: "cat a.ts && pnpm test",
      commandActions: [
        { type: "read", command: "cat a.ts", path: "a.ts" },
        { type: "unknown", command: "pnpm test" },
      ],
    };

    expect(commandReads(input, input.command)).toStrictEqual(Option.none());
    expect(commandReads({ commandActions: [] }, "cat a.ts")).toStrictEqual(Option.none());
  });
});

import { describe, expect, it } from "@effect/vitest";
import { describeProblem, helpStyleFor, parseCommandLine } from "@reintersect/sdk/internal/cli-kit";
import { Array } from "effect";
import { CREATE_SHAPE, CREATE_SHAPES } from "./command";
import { launcherFor, namingFor, renderHelp } from "./help";

const NPM = launcherFor("npm");

const parse = (...args: ReadonlyArray<string>) => parseCommandLine(CREATE_SHAPES, args);

const problemOf = (...args: ReadonlyArray<string>) => {
  const line = parse(...args);

  return line._tag === "Invalid"
    ? describeProblem(line.problem, namingFor(NPM))
    : `not invalid: ${line._tag}`;
};

describe("create-reintersect help", () => {
  it("describes every flag without the framework's built-in options", () => {
    const help = renderHelp({ shape: CREATE_SHAPE, launcher: NPM, style: helpStyleFor(false) });
    const flagLines = help.split("\n").filter((line) => /^ {2}(-\w, | {4})--/u.test(line));

    expect(help).toContain("USAGE\n  npm create reintersect@latest [directory] -- [flags]");
    expect(flagLines).toHaveLength(CREATE_SHAPE.flags.length + 2);
    expect(Array.every(flagLines, (line) => /--\S+.* {4}\S/u.test(line))).toBe(true);
    expect(help).toContain("-t, --template <name>");
    expect(help).toMatch(/\n {2}effect {6}Serve it with Effect's HttpLayerRouter\./u);
    expect(help).not.toMatch(/--completions|--log-level|--wizard|This setting is optional/u);
    expect(help).not.toContain("\u001B");
  });

  it("writes usage for the package manager that ran it", () => {
    expect(
      renderHelp({
        shape: CREATE_SHAPE,
        launcher: launcherFor("pnpm"),
        style: helpStyleFor(false),
      }),
    ).toContain("$ pnpm create reintersect my-app --template next");
  });

  it("asks for help or runs the command", () => {
    expect(parse()).toStrictEqual({ _tag: "Run", path: [] });
    expect(parse("tasks", "-t", "next", "-y")).toStrictEqual({ _tag: "Run", path: [] });
    expect(parse("tasks", "--template=effect", "--no-git=true")).toStrictEqual({
      _tag: "Run",
      path: [],
    });
    expect(parse("tasks", "--help")).toStrictEqual({ _tag: "Help", path: [] });
  });

  it("explains a bad command line instead of treating it as a folder name", () => {
    expect(problemOf("--frob")).toBe(
      "create-reintersect doesn't have a --frob flag. Run npm create reintersect@latest -- --help to see its flags.",
    );
    expect(problemOf("--templat", "next")).toBe(
      "create-reintersect doesn't have a --templat flag. Did you mean --template?",
    );
    expect(problemOf("tasks", "--template", "rails")).toBe(
      '--template takes hosted, next, hono-bun or effect, not "rails".',
    );
    expect(problemOf("--pm")).toBe(
      "--pm needs a value. Run npm create reintersect@latest -- --help to see how to use it.",
    );
    expect(problemOf("tasks", "--yes", "false")).toBe(
      '--yes takes its value after "=", like --yes=false.',
    );
    expect(problemOf("tasks", "more")).toBe(
      'create-reintersect doesn\'t take "more". Run npm create reintersect@latest -- --help to see how to use it.',
    );
  });
});

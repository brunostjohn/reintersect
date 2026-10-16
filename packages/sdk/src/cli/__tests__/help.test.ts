import { describe, expect, it } from "@effect/vitest";
import { Array, Record } from "effect";
import { COMMAND_SHAPES } from "#cli/commands";
import { parseCommandLine } from "#cli/help/argv";
import { orList } from "#cli/help/layout";
import { describeProblem } from "#cli/help/problems";
import { REINTERSECT_NAMING, renderHelp } from "#cli/help/render";
import { COMMAND_HELP } from "#cli/help/spec";
import { helpStyleFor } from "#cli/help/style";
import { pathKey } from "#cli/help/usage";

const PLAIN = helpStyleFor(false);

const helpAt = (...path: ReadonlyArray<string>) =>
  renderHelp({ shapes: COMMAND_SHAPES, path, style: PLAIN });

const parse = (...args: ReadonlyArray<string>) => parseCommandLine(COMMAND_SHAPES, args);

const problemOf = (...args: ReadonlyArray<string>) => {
  const line = parse(...args);

  return line._tag === "Invalid"
    ? describeProblem(line.problem, REINTERSECT_NAMING)
    : `not invalid: ${line._tag}`;
};

describe("reintersect help", () => {
  it("documents every command, flag and argument the CLI defines", () => {
    const shapes = Record.values(COMMAND_SHAPES);

    expect(Array.map(shapes, ({ path }) => pathKey(path)).sort()).toStrictEqual(
      Record.keys(COMMAND_HELP).sort(),
    );

    Array.forEach(shapes, (shape) => {
      const help = COMMAND_HELP[pathKey(shape.path)];
      const listed = Array.flatMap(help?.groups ?? [], ({ commands }) => commands);

      expect(Array.map(shape.flags, ({ long }) => long).sort()).toStrictEqual(
        Record.keys(help?.flags ?? {}).sort(),
      );
      expect([...shape.children].sort()).toStrictEqual([...listed].sort());
      expect(help?.examples.length).toBeGreaterThan(0);
    });
  });

  it("prints grouped commands without the framework's built-in options", () => {
    const root = helpAt();

    expect(root).toContain("USAGE\n  reintersect <command> [flags]");
    expect(root.indexOf("DEVELOP")).toBeLessThan(root.indexOf("SHIP"));
    expect(root).toMatch(/\n {2}dev {7}Run your app locally/u);
    expect(root).toContain("\n      --version    Show the CLI version.");
    expect(root).not.toMatch(/--completions|--log-level|--wizard|This setting is optional/u);
    expect(root).not.toContain("\u001B");
  });

  it("shows a command's flags with their values and examples", () => {
    const build = helpAt("build");
    const logs = helpAt("logs");

    expect(build).toMatch(/--target <workerd\|node> {4}workerd for Reintersect hosting/u);
    expect(build).toContain("$ reintersect build --target node");
    expect(logs).toContain("-f, --follow");
    expect(logs).toContain("    --limit <n>");
    expect(helpAt("env", "set")).toContain("USAGE\n  reintersect env set <KEY> [flags]");
  });

  it("styles help only when asked to", () => {
    expect(renderHelp({ shapes: COMMAND_SHAPES, path: [], style: helpStyleFor(true) })).toContain(
      "\u001B[1mUSAGE",
    );
  });

  it("finds help requests anywhere on the command line", () => {
    expect(parse()).toStrictEqual({ _tag: "Help", path: [] });
    expect(parse("env")).toStrictEqual({ _tag: "Help", path: ["env"] });
    expect(parse("deploy", "--app", "app_1", "-h")).toStrictEqual({
      _tag: "Help",
      path: ["deploy"],
    });
    expect(parse("help", "env", "set")).toStrictEqual({ _tag: "Help", path: ["env", "set"] });
    expect(parse("logs", "-f", "--limit=5")).toStrictEqual({ _tag: "Run", path: ["logs"] });
    expect(parse("--version")).toStrictEqual({ _tag: "Run", path: [] });
  });

  it("takes boolean values after an equals sign, like gh", () => {
    expect(parse("deploy", "--preview=false")).toStrictEqual({ _tag: "Run", path: ["deploy"] });
    expect(problemOf("deploy", "--preview", "false")).toBe(
      '--preview takes its value after "=", like --preview=false.',
    );
    expect(problemOf("deploy", "--preview=maybe")).toBe(
      '--preview takes true or false, not "maybe".',
    );
  });

  it("explains usage mistakes and suggests the closest name", () => {
    expect(problemOf("deplyo")).toBe('Unknown command "deplyo". Did you mean reintersect deploy?');
    expect(problemOf("launch")).toBe(
      'Unknown command "launch". Run reintersect --help to see the commands.',
    );
    expect(problemOf("build", "--entyr", "src/app.ts")).toBe(
      "reintersect build doesn't have a --entyr flag. Did you mean --entry?",
    );
    expect(problemOf("build", "--target", "bun")).toBe(
      '--target takes workerd or node, not "bun".',
    );
    expect(problemOf("logs", "--limit", "ten")).toBe('--limit takes a whole number, not "ten".');
    expect(problemOf("dev", "--port")).toBe(
      "--port needs a value. Run reintersect dev --help to see how to use it.",
    );
    expect(problemOf("env", "set")).toBe(
      "reintersect env set needs a KEY. Run reintersect env set --help for examples.",
    );
    expect(problemOf("build", "now")).toBe(
      'reintersect build doesn\'t take "now". Run reintersect build --help to see how to use it.',
    );
    expect(parse("whoami", "--json")).toStrictEqual({ _tag: "Run", path: ["whoami"] });
  });

  it("lists one, two or more choices", () => {
    expect(orList([])).toBe("");
    expect(orList(["zod"])).toBe("zod");
    expect(orList(["npm", "pnpm", "bun"])).toBe("npm, pnpm or bun");
  });
});

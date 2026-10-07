import { describe, expect, it, vi } from "vitest";
import { taskActions } from "./activityNavigation";

const SUBAGENT = { id: "task-agent", kind: "Subagent" } as const;

const BACKGROUND = { id: "task-server", kind: "BackgroundCommand" } as const;

const COMMAND = { id: "task-python", kind: "Command" } as const;

const keysOf = (actions: ReturnType<typeof taskActions>) => actions.map(({ key }) => key);

describe("taskActions", () => {
  it("offers nothing without navigation", () => {
    expect(taskActions({ navigation: undefined, task: SUBAGENT })).toStrictEqual([]);
    expect(taskActions({ navigation: {}, task: BACKGROUND })).toStrictEqual([]);
  });

  it("opens a subagent by its task id", () => {
    const openSubagent = vi.fn();
    const actions = taskActions({ navigation: { openSubagent }, task: SUBAGENT });

    expect(keysOf(actions)).toStrictEqual(["openSubagent"]);

    actions[0]?.run();

    expect(openSubagent).toHaveBeenCalledWith("task-agent");
  });

  it("shows a background command's output and never offers a terminal it has no TTY for", () => {
    const navigation = { showOutput: vi.fn(), attachTerminal: vi.fn() };

    expect(keysOf(taskActions({ navigation, task: BACKGROUND }))).toStrictEqual(["showOutput"]);
    expect(keysOf(taskActions({ navigation, task: BACKGROUND, attachable: true }))).toStrictEqual([
      "showOutput",
    ]);
  });

  it("attaches a terminal to a command only when its row is interactive and running", () => {
    const attachTerminal = vi.fn();
    const navigation = { showOutput: vi.fn(), attachTerminal };

    expect(keysOf(taskActions({ navigation, task: COMMAND }))).toStrictEqual(["showOutput"]);

    const actions = taskActions({ navigation, task: COMMAND, attachable: true });

    expect(keysOf(actions)).toStrictEqual(["showOutput", "attachTerminal"]);

    actions[1]?.run();

    expect(attachTerminal).toHaveBeenCalledWith("task-python");
  });

  it("never offers a subagent control on a command or the reverse", () => {
    const navigation = { openSubagent: vi.fn(), showOutput: vi.fn(), attachTerminal: vi.fn() };

    expect(keysOf(taskActions({ navigation, task: SUBAGENT, attachable: true }))).toStrictEqual([
      "openSubagent",
    ]);
    expect(
      taskActions({ navigation, task: { id: "setup", kind: "RepositorySetup" }, attachable: true }),
    ).toStrictEqual([]);
  });

  it("shows a monitor's events and never offers a terminal or a subagent", () => {
    const showOutput = vi.fn();
    const navigation = { openSubagent: vi.fn(), showOutput, attachTerminal: vi.fn() };
    const actions = taskActions({
      navigation,
      task: { id: "watch", kind: "Monitor" },
      attachable: true,
    });

    expect(keysOf(actions)).toStrictEqual(["showOutput"]);

    actions[0]?.run();

    expect(showOutput).toHaveBeenCalledWith("watch");
  });
});

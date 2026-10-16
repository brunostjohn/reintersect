/** @jsxImportSource react */
import type { CheckReport, LogEntryView } from "#cli/ui/types";
import { Atom, Registry, RegistryContext } from "@effect-atom/atom-react";
import { render } from "ink-testing-library";
import { describe, expect, it } from "vitest";
import {
  DevView,
  FindingsScreen,
  LogEntryLines,
  LoginScreen,
  ReportScreen,
  SignedInScreen,
  TableScreen,
  TaskList,
  TaskListScreen,
  type TaskListState,
} from "#cli/ui/screens/index";

const PROMPT = {
  userCode: "BCDF-GHJK",
  verificationUri: "https://app.reintersect.com/cli?code=BCDF-GHJK",
};

const ENTRY: LogEntryView = {
  receivedAt: new Date("2026-10-05T10:00:00.000Z"),
  outcome: "ok",
  deliveryId: "delivery_1",
  cpuTimeMs: 3,
  logs: [{ level: "log", message: "rendered" }],
  exceptions: [{ name: "TypeError", message: "nope" }],
  droppedLogs: 2,
  truncated: true,
};

const REPORT: CheckReport = {
  findings: [
    {
      severity: "error",
      code: "block-not-registered",
      message: "GoNoGo is used but never added with addBlock",
      file: "src/app.tsx",
      line: 12,
      column: 5,
      hint: "Add .addBlock(GoNoGo) to the app.",
    },
    { severity: "warning", code: "default-export", message: "Export the app by name" },
  ],
};

const frameOf = (node: Parameters<typeof render>[0]) => render(node).lastFrame() ?? "";

const nextTick = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("login screens", () => {
  it("boxes the code and shows the link while waiting", () => {
    const frame = frameOf(<LoginScreen prompt={PROMPT} phase="waiting" />);

    expect(frame).toContain("BCDF-GHJK");
    expect(frame).toContain(PROMPT.verificationUri);
    expect(frame).toContain("Waiting for approval in your browser");
    expect(frame).toContain("╭");
  });

  it("confirms approval and the signed-in member", () => {
    expect(frameOf(<LoginScreen prompt={PROMPT} phase="approved" />)).toContain(
      "Approved in the browser.",
    );
    expect(
      frameOf(
        <SignedInScreen workspace="Acme" email="bruno@example.com" file="/home/.config/x.json" />,
      ),
    ).toContain("Signed in to Acme as bruno@example.com.");
  });
});

describe("task list", () => {
  const STATE: TaskListState = {
    title: "Deploying to preview",
    tasks: [
      {
        id: "inspect",
        label: "Read your app",
        running: "Reading your app",
        done: "Read your app",
        state: "done",
        detail: "Launchpad (launchpad)",
      },
      {
        id: "bundle",
        label: "Bundle for Reintersect hosting",
        running: "Bundling for Reintersect hosting",
        done: "Bundled for Reintersect hosting",
        state: "skipped",
        detail: "self-hosted",
      },
      {
        id: "release",
        label: "Publish the version",
        running: "Publishing the version",
        done: "Published",
        state: "failed",
      },
      { id: "later", label: "Do it later", running: "Doing it", done: "Did it", state: "pending" },
    ],
  };

  it("shows each state with its detail", () => {
    const frame = frameOf(<TaskList {...STATE} />);

    expect(frame).toContain("Deploying to preview");
    expect(frame).toContain("✔ Read your app Launchpad (launchpad)");
    expect(frame).toContain("- Bundle for Reintersect hosting self-hosted");
    expect(frame).toContain("✖ Publish the version");
    expect(frame).toContain("○ Do it later");
  });

  it("shows the running label with an ellipsis", () => {
    const running: TaskListState = {
      ...STATE,
      tasks: STATE.tasks.map((task) =>
        task.id === "later" ? { ...task, state: "running" as const } : task,
      ),
    };

    expect(frameOf(<TaskList {...running} />)).toContain("Doing it…");
  });

  it("follows the atom as the Effect side updates it", async () => {
    const registry = Registry.make();
    const atom = Atom.keepAlive(Atom.make<TaskListState>(STATE));
    const view = render(
      <RegistryContext.Provider value={registry}>
        <TaskListScreen atom={atom} />
      </RegistryContext.Provider>,
    );

    registry.update(atom, (state) => ({
      ...state,
      tasks: state.tasks.map((task) =>
        task.id === "later" ? { ...task, state: "done" as const, detail: "version 7" } : task,
      ),
    }));
    await nextTick();

    expect(view.lastFrame()).toContain("✔ Did it version 7");
    view.unmount();
    registry.dispose();
  });
});

describe("results", () => {
  it("renders a report with fields and calm notes", () => {
    const frame = frameOf(
      <ReportScreen
        title="Deployed version 7 of Launchpad to preview."
        fields={[
          { label: "Version id", value: "version_7" },
          { label: "Playground", value: "https://app.reintersect.com/dev/app_1" },
        ]}
        notes={["Some installs stay on the previous version."]}
        json={{}}
      />,
    );

    expect(frame).toContain("✔ Deployed version 7 of Launchpad to preview.");
    expect(frame).toMatch(/Version id\s+version_7/u);
    expect(frame).toContain("› Some installs stay on the previous version.");
  });

  it("renders tables and their empty state", () => {
    const columns = [
      { key: "key", title: "KEY" },
      { key: "target", title: "TARGET" },
    ];

    expect(
      frameOf(
        <TableScreen
          columns={columns}
          rows={[{ key: "API_TOKEN", target: "production" }]}
          empty="none"
        />,
      ),
    ).toMatch(/KEY\s+TARGET\nAPI_TOKEN\s+production/u);
    expect(frameOf(<TableScreen columns={columns} rows={[]} empty="No variables yet." />)).toBe(
      "No variables yet.",
    );
  });

  it("renders log entries with lines and exceptions", () => {
    const frame = frameOf(<LogEntryLines entry={ENTRY} />);

    expect(frame).toContain("2026-10-05 10:00:00  ok  delivery_1  3 ms CPU");
    expect(frame).toContain("log   rendered");
    expect(frame).toContain("! TypeError: nope");
    expect(frame).toContain("(2 more lines were dropped)");
  });

  it("groups findings by severity with locations and a summary", () => {
    const frame = frameOf(<FindingsScreen {...REPORT} />);

    expect(frame.indexOf("Errors")).toBeLessThan(frame.indexOf("Warnings"));
    expect(frame).toContain("src/app.tsx:12:5");
    expect(frame).toContain("Add .addBlock(GoNoGo) to the app.");
    expect(frame).toContain("1 error, 1 warning, 0 notes.");
    expect(frameOf(<FindingsScreen findings={[]} />)).toContain("No problems found.");
  });
});

describe("dev panel", () => {
  it("shows the app, relay state and recent deliveries", () => {
    const frame = frameOf(
      <DevView
        app={{
          name: "Launchpad",
          slug: "launchpad-1a2b3c",
          created: true,
          playgroundUrl: "https://app.reintersect.com/dev/app_dev",
        }}
        origin="http://127.0.0.1:4321"
        relay="connected"
        attempt={0}
        building={false}
        deliveries={[
          { id: 1, type: "block.render", status: 200, durationMs: 34 },
          { id: 2, type: "block.action", status: 502, durationMs: 12, failure: "boom" },
        ]}
        notices={[]}
      />,
    );

    expect(frame).toContain("Launchpad (launchpad-1a2b3c)");
    expect(frame).toContain("http://127.0.0.1:4321");
    expect(frame).toContain("https://app.reintersect.com/dev/app_dev");
    expect(frame).toContain("● Connected");
    expect(frame).toMatch(/block\.render\s+200\s+34 ms/u);
    expect(frame).toContain("boom");
  });

  it("shows reconnect attempts before the first sync", () => {
    const frame = frameOf(
      <DevView relay="reconnecting" attempt={3} building deliveries={[]} notices={[]} />,
    );

    expect(frame).toContain("Reconnecting… (attempt 3)");
    expect(frame).toContain("after the first sync");
    expect(frame).toContain("No deliveries yet.");
  });
});

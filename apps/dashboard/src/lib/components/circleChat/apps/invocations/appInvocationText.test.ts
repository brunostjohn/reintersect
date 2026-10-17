import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
import type { InstalledIntegrationApp } from "$lib/components/editor/adapters/types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  failureDetail,
  invocationBlockAttrs,
  invocationLabel,
  lineText,
  privateDocumentOf,
  thinkingText,
} from "./appInvocationText";

const MANIFEST: IntegrationManifest = {
  blocks: [],
  references: [],
  messageActions: [{ id: "create-issue", label: "Create issue" }],
  commands: [],
  events: [],
};

const LINEAR: InstalledIntegrationApp = {
  appId: "app-linear",
  installId: "install-linear",
  slug: "linear",
  name: "Linear",
  iconAssetId: null,
  dev: false,
  versionId: "version-1",
  manifest: Option.some(MANIFEST),
};

describe("invocationLabel", () => {
  const action = { kind: "MessageAction", label: null } as const;

  it("names a command by its slash form and an action by its manifest label", () => {
    expect(
      invocationLabel({ kind: "Command", name: "deploy", label: null, app: Option.none() }),
    ).toBe("/deploy");
    expect(invocationLabel({ ...action, name: "create-issue", app: Option.some(LINEAR) })).toBe(
      "Create issue",
    );
    expect(invocationLabel({ ...action, name: "gone", app: Option.some(LINEAR) })).toBe("gone");
  });

  it("keeps the label it ran under after the app is uninstalled", () => {
    expect(
      invocationLabel({
        kind: "MessageAction",
        name: "file-as-task",
        label: "File as a task",
        app: Option.none(),
      }),
    ).toBe("File as a task");
    expect(
      invocationLabel({
        kind: "MessageAction",
        name: "create-issue",
        label: "Open an issue",
        app: Option.some(LINEAR),
      }),
    ).toBe("Open an issue");
  });
});

describe("thinkingText", () => {
  it("says the app is thinking, then that the runner is still waiting", () => {
    expect(thinkingText("Acme Deploys", false)).toBe("Acme Deploys is thinking…");
    expect(thinkingText("Acme Deploys", true)).toBe("Still waiting on Acme Deploys…");
  });
});

describe("lineText", () => {
  const command = { kind: "Command", name: "deploy", status: "Running" } as const;

  it("moves from used to still waiting, and says when the app deferred", () => {
    expect(lineText({ invocation: command, app: "Linear", waited: false })).toBe(
      "You used /deploy",
    );
    expect(lineText({ invocation: command, app: "Linear", waited: true })).toBe(
      "Still waiting on Linear…",
    );
    expect(
      lineText({ invocation: { ...command, status: "Deferred" }, app: "Linear", waited: true }),
    ).toBe("Linear is working on it");
    expect(
      lineText({
        invocation: { ...command, kind: "MessageAction" },
        app: "Linear",
        waited: false,
      }),
    ).toBe("Sent to Linear");
  });
});

describe("failureDetail", () => {
  it("prefers the app's own message, then explains timeouts and lost reach", () => {
    expect(failureDetail({ failureMessage: "Service is frozen", failureReason: "app" }, "A")).toBe(
      "Service is frozen",
    );
    expect(failureDetail({ failureMessage: null, failureReason: "timeout" }, "Linear")).toBe(
      "Linear didn't answer in time.",
    );
    expect(failureDetail({ failureMessage: null, failureReason: "app" }, "Linear")).toBeUndefined();
  });

  it("asks the developer to start the dev server when it's offline", () => {
    expect(
      failureDetail({ failureMessage: null, failureReason: "dev_offline" }, "Smoke Poll"),
    ).toBe("Smoke Poll's dev server isn't running. Start it with reintersect dev and try again.");
  });
});

describe("privateDocumentOf", () => {
  it("renders only a document root", () => {
    const doc = { type: "doc", content: [] };

    expect(privateDocumentOf(doc)).toStrictEqual(Option.some(doc));
    expect(privateDocumentOf({ type: "paragraph" })).toStrictEqual(Option.none());
    expect(privateDocumentOf(null)).toStrictEqual(Option.none());
  });
});

describe("invocationBlockAttrs", () => {
  it("falls back to the app name when the block has no summary yet", () => {
    expect(
      invocationBlockAttrs(
        { id: "block-1", appId: "app-1", blockType: "deploy", summary: " " },
        "A",
      ),
    ).toEqual({
      blockId: "block-1",
      appId: "app-1",
      blockType: "deploy",
      title: "A",
      summary: "A",
    });
  });
});

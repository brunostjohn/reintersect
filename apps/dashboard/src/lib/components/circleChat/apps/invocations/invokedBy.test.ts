import { describe, expect, it } from "vitest";
import { answeredInvocationIds, invocationAppIdentity, invokedBy, invokedByOf } from "./invokedBy";

const SAM = {
  id: "member-sam",
  user: { id: "user-sam", name: "Sam Rivera", firstName: "Sam", lastName: "Rivera" },
};

const SOURCE = {
  id: "invocation-1",
  kind: "Command",
  name: "deploy",
  installId: "install-deploys",
  optionsSummary: "api · prod",
  invokerMemberId: SAM.id,
  invoker: SAM,
  targetCommentId: "message-1",
} as const;

describe("invokedBy", () => {
  it("names who used a command, and only points a message action at its target", () => {
    expect(invokedBy(SOURCE, "member-bruno")).toMatchObject({
      invocationId: "invocation-1",
      kind: "Command",
      optionsSummary: "api · prod",
      invoker: { shortName: "Sam", isViewer: false },
      targetMessageId: null,
    });
    expect(
      invokedBy({ ...SOURCE, kind: "MessageAction", name: "create-issue" }, "member-bruno"),
    ).toMatchObject({ kind: "MessageAction", targetMessageId: "message-1" });
  });

  it("carries the label the action ran under", () => {
    expect(
      invokedBy(
        { ...SOURCE, kind: "MessageAction", name: "file-as-task", label: "File as a task" },
        "member-bruno",
      ).label,
    ).toBe("File as a task");
    expect(invokedBy(SOURCE, "member-bruno").label).toBeNull();
  });

  it("marks the viewer's own run so the line reads You", () => {
    expect(invokedBy(SOURCE, SAM.id).invoker.isViewer).toBe(true);
    expect(invokedByOf(null, SAM.id)).toBeNull();
  });
});

describe("answeredInvocationIds", () => {
  it("collects the invocations whose answers are loaded", () => {
    expect(
      answeredInvocationIds([
        { appInvocationResult: { id: "invocation-1" } },
        { appInvocationResult: null },
        undefined,
      ]),
    ).toEqual(new Set(["invocation-1"]));
  });
});

describe("invocationAppIdentity", () => {
  it("draws the app row with the app's identity, or an unknown app", () => {
    expect(
      invocationAppIdentity({
        ...SOURCE,
        status: "Running",
        createdAt: 0,
        appId: "app_deploys",
        app: { name: "Acme Deploys", iconAssetId: null },
      }),
    ).toMatchObject({ kind: "app", name: "Acme Deploys", appId: "app_deploys" });
  });
});

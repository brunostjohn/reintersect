import type { AppInvocationRow } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { failureDetail } from "./appInvocationText";
import {
  invocationMessageBody,
  invocationNoticeOf,
  invocationPresentation,
  isBoardInvocation,
  isPendingInvocation,
} from "./invocationPresentation";

const DOCUMENT = { type: "doc", content: [{ type: "paragraph" }] };

const NOTICE = { tone: "success", text: "Deployed api" } as const;

const BLOCK = { id: "block-1", appId: "app-1", blockType: "deploy", summary: "" };

const invocation = (fields: Partial<AppInvocationRow>): AppInvocationRow => ({
  id: "invocation-1",
  kind: "Command",
  name: "deploy",
  installId: "install-1",
  status: "Answered",
  createdAt: 0,
  ...fields,
});

describe("invocationNoticeOf", () => {
  it("reads a stored notice and ignores anything else", () => {
    expect(invocationNoticeOf(NOTICE)).toStrictEqual(Option.some(NOTICE));
    expect(invocationNoticeOf({ tone: "loud", text: "Hi" })).toStrictEqual(Option.none());
    expect(invocationNoticeOf(null)).toStrictEqual(Option.none());
  });
});

describe("invocationPresentation", () => {
  it("shows a line while the app works", () => {
    expect(invocationPresentation(invocation({ status: "Running" }))).toStrictEqual({
      kind: "pending",
    });
    expect(invocationPresentation(invocation({ status: "Deferred" }))).toStrictEqual({
      kind: "pending",
    });
  });

  it("shows the compact notice card for a public answer or a notice-only private answer", () => {
    expect(
      invocationPresentation(invocation({ visibility: "Public", notice: NOTICE })),
    ).toStrictEqual({ kind: "notice", notice: NOTICE });
    expect(
      invocationPresentation(invocation({ visibility: "Private", notice: NOTICE })),
    ).toStrictEqual({ kind: "notice", notice: NOTICE });
  });

  it("keeps a private answer with content or a block in the private card", () => {
    expect(
      invocationPresentation(
        invocation({ visibility: "Private", notice: NOTICE, privateContent: DOCUMENT }),
      ),
    ).toStrictEqual({ kind: "answer" });
    expect(
      invocationPresentation(invocation({ visibility: "Private", blocks: [BLOCK] })),
    ).toStrictEqual({ kind: "answer" });
  });

  it("shows a failure card with the app's notice text", () => {
    const failed = invocation({
      status: "Failed",
      failureReason: "app_error",
      failureMessage: "Production is frozen",
    });

    expect(invocationPresentation(failed)).toStrictEqual({ kind: "answer" });
    expect(failureDetail(failed, "Linear")).toBe("Production is frozen");
  });
});

describe("isBoardInvocation", () => {
  it("keeps lines, notices, failures and private answers under the post or reply", () => {
    expect(isBoardInvocation(invocation({ status: "Deferred" }))).toBe(true);
    expect(isBoardInvocation(invocation({ visibility: "Private", privateContent: DOCUMENT }))).toBe(
      true,
    );
    expect(isBoardInvocation(invocation({ visibility: "Public", notice: NOTICE }))).toBe(true);
    expect(isBoardInvocation(invocation({ status: "Failed", failureReason: "timeout" }))).toBe(
      true,
    );
  });

  it("leaves a public answer with nothing to show to the reply in the thread", () => {
    expect(isBoardInvocation(invocation({ visibility: "Public" }))).toBe(false);
  });
});

describe("invocationMessageBody", () => {
  const bodyOf = (fields: Partial<AppInvocationRow>) =>
    invocationMessageBody({
      invocation: invocation(fields),
      app: "Acme Deploys",
      label: "/deploy",
    });

  it("thinks while the app runs or works on a deferred answer", () => {
    expect(bodyOf({ status: "Running" })).toStrictEqual({ kind: "thinking" });
    expect(bodyOf({ status: "Deferred" })).toStrictEqual({ kind: "thinking" });
    expect(isPendingInvocation({ status: "Deferred" })).toBe(true);
    expect(isPendingInvocation({ status: "Failed" })).toBe(false);
  });

  it("turns a failure into a danger notice with the reason, or names the command", () => {
    expect(bodyOf({ status: "Failed", failureReason: "timeout" })).toStrictEqual({
      kind: "failed",
      notice: { tone: "danger", text: "Acme Deploys didn't answer in time." },
    });
    expect(bodyOf({ status: "Failed", failureReason: "app_error" })).toStrictEqual({
      kind: "failed",
      notice: { tone: "danger", text: "Acme Deploys couldn't run /deploy" },
    });
    expect(
      bodyOf({
        status: "Failed",
        notice: { tone: "warning", text: "Frozen" },
        failureMessage: "Frozen",
      }),
    ).toStrictEqual({ kind: "failed", notice: { tone: "warning", text: "Frozen" } });
  });

  it("keeps a private answer in the row with its notice above, and a notice alone as a notice", () => {
    expect(
      bodyOf({ visibility: "Private", privateContent: DOCUMENT, notice: NOTICE }),
    ).toStrictEqual({ kind: "private", notice: NOTICE });
    expect(bodyOf({ visibility: "Private", blocks: [BLOCK] })).toStrictEqual({
      kind: "private",
      notice: null,
    });
    expect(bodyOf({ visibility: "Public", notice: NOTICE })).toStrictEqual({
      kind: "notice",
      notice: NOTICE,
    });
  });
});

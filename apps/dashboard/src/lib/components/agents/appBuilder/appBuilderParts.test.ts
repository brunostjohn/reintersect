import type { TryAppPreviewFailureReason } from "@reintersect/database/agentTranscript";
import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
import { Array, Option, Record } from "effect";
import { describe, expect, it } from "vitest";
import {
  accessChangesLine,
  appBuilderActivityOf,
  isAppBuilderToolPart,
  pendingTryParts,
  playgroundHref,
  proposalOf,
  publishReviewHref,
  publishStatusLine,
  readyPreviewOf,
} from "./appBuilderParts";
import {
  STORY_PREVIEW,
  STORY_PROPOSAL,
  STORY_TRY_ANSWER,
  STORY_TRY_APPROVAL,
  STORY_TRY_ATTRS,
  STORY_TRY_BLOCK,
  storyPart,
  storyRequest,
  storyTryPart,
} from "./storyFixtures";
import { tryApprovalActivity, tryApprovalRequestOf, tryBlockOf } from "./tryPreviewParts";

const shown = storyPart({ state: "output-available", output: STORY_PREVIEW });

const proposed = storyPart({
  type: "tool-ProposeAppPublish",
  state: "output-available",
  output: STORY_PROPOSAL,
});

describe("app builder parts", () => {
  it("recognises only the preview, try and publish tools", () => {
    expect(isAppBuilderToolPart({ type: "tool-ShowAppPreview" })).toBe(true);
    expect(isAppBuilderToolPart({ type: "tool-TryAppPreview" })).toBe(true);
    expect(isAppBuilderToolPart({ type: "tool-ProposeAppPublish" })).toBe(true);
    expect(isAppBuilderToolPart({ type: "tool-ShowPreview" })).toBe(false);
    expect(isAppBuilderToolPart({ type: "tool-integration_insert_polls_poll" })).toBe(false);
  });

  it("reads a ready preview and a proposal only from their own tool", () => {
    expect(readyPreviewOf(shown)).toStrictEqual(Option.some(STORY_PREVIEW));
    expect(proposalOf(proposed)).toStrictEqual(Option.some(STORY_PROPOSAL));
    expect(proposalOf({ ...shown, output: STORY_PROPOSAL })).toStrictEqual(Option.none());
    expect(readyPreviewOf(storyPart())).toStrictEqual(Option.none());
  });

  it("describes the preview step while it runs, once it is ready and when it fails", () => {
    expect(appBuilderActivityOf(storyPart())).toStrictEqual({
      icon: "preview",
      label: "Getting the playground link…",
    });
    expect(appBuilderActivityOf(shown)).toStrictEqual({
      icon: "preview",
      label: "Shared a preview of Standup Poll.",
    });
    expect(
      appBuilderActivityOf(
        storyPart({
          state: "output-available",
          output: { status: "failed", reason: "not-preview" },
        }),
      ),
    ).toStrictEqual({
      icon: "alert",
      label: "That version isn't a preview, so it has no playground link.",
    });
    expect(
      appBuilderActivityOf(storyPart({ state: "output-error", errorText: "boom" })),
    ).toStrictEqual({ icon: "alert", label: "Couldn't get the playground link." });
  });

  it("describes the publish step while it runs, once proposed and when refused", () => {
    expect(appBuilderActivityOf({ ...proposed, state: "input-available" })).toStrictEqual({
      icon: "publish",
      label: "Asking to publish the app…",
    });
    expect(appBuilderActivityOf(proposed)).toStrictEqual({
      icon: "publish",
      label: "Asked to publish Standup Poll.",
    });
    expect(
      appBuilderActivityOf({
        ...proposed,
        output: { status: "failed", reason: "already-published" },
      }),
    ).toStrictEqual({ icon: "alert", label: "That version is already published." });
    expect(appBuilderActivityOf({ ...proposed, output: { status: "queued" } })).toStrictEqual({
      icon: "alert",
      label: "Couldn't ask to publish the app.",
    });
  });

  it("sums up the access a publish asks for in one line", () => {
    expect(accessChangesLine(STORY_PROPOSAL)).toBe(
      "First publish. It asks for workspace data, outside hosts and workspace events.",
    );
    expect(accessChangesLine({ firstPublish: true, accessChanges: [] })).toBe(
      "First publish. It doesn't ask for any workspace access.",
    );
    expect(accessChangesLine({ firstPublish: false, accessChanges: ["mcp"] })).toBe(
      "Asks for more than the published version: agent tools.",
    );
    expect(accessChangesLine({ firstPublish: false, accessChanges: [] })).toBe(
      "Asks for nothing new since the published version.",
    );
  });

  it("says who reviews a pending request and who decided a settled one", () => {
    expect(publishStatusLine(storyRequest())).toBe("Waiting for a workspace admin");
    expect(publishStatusLine(storyRequest({ canDecide: true }))).toBe("You review this");
    expect(publishStatusLine(storyRequest({ status: "approved", decidedBy: "Maya Chen" }))).toBe(
      "Published by Maya Chen",
    );
    expect(publishStatusLine(storyRequest({ status: "declined" }))).toBe(
      "Declined by a workspace admin",
    );
    expect(publishStatusLine(storyRequest({ status: "superseded" }))).toBe(
      "A newer version replaced this request",
    );
  });

  it("links the playground and the admin review in the dashboard", () => {
    expect(playgroundHref(STORY_PREVIEW)).toBe(
      "/dev/app-standup-poll?version=version-standup-poll-3",
    );
    expect(publishReviewHref("request-standup-poll")).toBe(
      "/apps/install?publish=request-standup-poll",
    );
  });
});

const TRY_FAILURE_LABELS = {
  "not-found": "Couldn't try /standup. That preview wasn't found.",
  "not-preview": "Couldn't try /standup. That version isn't a preview.",
  "not-this-conversation":
    "Couldn't try /standup. That preview wasn't deployed in this conversation.",
  "not-installed": "Couldn't try /standup. Your development install runs a different version.",
  "unknown-command": "Couldn't try /standup. The app has no command by that name.",
  "unknown-action": "Couldn't try /standup. The app has no message action by that name.",
  "invalid-input": "Couldn't try /standup. The app didn't accept that input.",
  "app-error": "Couldn't try /standup. The app ran into an error.",
  timeout: "Couldn't try /standup. The app took too long to answer.",
  unreachable: "Couldn't try /standup. Reintersect couldn't reach the app.",
  "invalid-answer": "Couldn't try /standup. The app's answer wasn't valid.",
  "needs-approval": "Couldn't try /standup. It needs approval, and no one was around to give it.",
} satisfies Record.ReadonlyRecord<TryAppPreviewFailureReason, string>;

const tried = (output: unknown) => storyTryPart({ state: "output-available", output });

const refused = (status: string) =>
  tried({ status, approvalId: STORY_TRY_APPROVAL.approvalId, message: "Refused" });

const waiting = storyTryPart({
  state: "output-available",
  preliminary: true,
  output: STORY_TRY_APPROVAL,
});

describe("try app preview parts", () => {
  it("names the run while it runs and once the app answered, waited or deferred", () => {
    expect(appBuilderActivityOf(storyTryPart())).toStrictEqual({
      icon: "try",
      label: "Trying /standup…",
    });
    expect(appBuilderActivityOf(tried(STORY_TRY_ANSWER))).toStrictEqual({
      icon: "try",
      label: "Tried /standup.",
    });
    expect(appBuilderActivityOf(tried({ ...STORY_TRY_ANSWER, status: "streaming" }))).toStrictEqual(
      { icon: "try", label: "Tried /standup. The app was still answering." },
    );
    expect(appBuilderActivityOf(tried({ ...STORY_TRY_ANSWER, status: "deferred" }))).toStrictEqual({
      icon: "try",
      label: "Tried /standup. The app will answer later.",
    });
  });

  it("shows a message action by its action id", () => {
    expect(
      appBuilderActivityOf(
        tried({ ...STORY_TRY_ANSWER, run: { kind: "messageAction", name: "summarize-thread" } }),
      ),
    ).toStrictEqual({ icon: "try", label: "Tried summarize-thread." });
    expect(
      appBuilderActivityOf(
        storyTryPart({
          input: { run: { kind: "messageAction", action: "summarize-thread", message: {} } },
        }),
      ),
    ).toStrictEqual({ icon: "try", label: "Trying summarize-thread…" });
  });

  it("labels every failure reason with the run name", () => {
    Array.forEach(Record.toEntries(TRY_FAILURE_LABELS), ([reason, label]) => {
      expect(
        appBuilderActivityOf(
          tried({ status: "failed", reason, run: STORY_TRY_ANSWER.run, findings: [] }),
        ),
      ).toStrictEqual({ icon: "alert", label });
    });
  });

  it("falls back to the input run, then to the preview, when the output names none", () => {
    expect(
      appBuilderActivityOf(tried({ status: "failed", reason: "timeout", findings: [] })),
    ).toStrictEqual({ icon: "alert", label: TRY_FAILURE_LABELS.timeout });
    expect(
      appBuilderActivityOf(storyTryPart({ state: "input-streaming", input: { appId: "app" } })),
    ).toStrictEqual({ icon: "try", label: "Trying the preview…" });
  });

  it("says the try failed when the tool errored or the output doesn't decode", () => {
    expect(
      appBuilderActivityOf(storyTryPart({ state: "output-error", errorText: "boom" })),
    ).toStrictEqual({ icon: "alert", label: "Couldn't try /standup." });
    expect(appBuilderActivityOf(tried({ status: "queued" }))).toStrictEqual({
      icon: "alert",
      label: "Couldn't try /standup.",
    });
  });

  it("reads the approval request only from a preliminary try output", () => {
    expect(tryApprovalRequestOf(waiting)).toStrictEqual(Option.some(STORY_TRY_APPROVAL));
    expect(tryApprovalRequestOf({ ...waiting, preliminary: false })).toStrictEqual(Option.none());
    expect(tryApprovalRequestOf({ ...waiting, type: "tool-ProposeAppPublish" })).toStrictEqual(
      Option.none(),
    );
    expect(appBuilderActivityOf(waiting)).toStrictEqual({
      icon: "try",
      label: "Trying /standup…",
    });
  });

  it("describes the approval while it waits and once it settles", () => {
    expect(tryApprovalActivity(waiting, "pending")).toStrictEqual({
      icon: "approval",
      label: "Waiting for approval to try /standup",
    });
    expect(tryApprovalActivity(waiting, "approved")).toStrictEqual({
      icon: "try",
      label: "Trying /standup…",
    });
    expect(tryApprovalActivity(waiting, "denied")).toStrictEqual({
      icon: "denied",
      label: "Approval to try /standup was denied.",
    });
    expect(tryApprovalActivity(waiting, "expired")).toStrictEqual({
      icon: "expired",
      label: "Approval to try /standup expired without an answer.",
    });
  });

  it("reads a refused approval from the final output", () => {
    expect(appBuilderActivityOf(refused("denied"))).toStrictEqual({
      icon: "denied",
      label: "Approval to try /standup was denied.",
    });
    expect(appBuilderActivityOf(refused("expired"))).toStrictEqual({
      icon: "expired",
      label: "Approval to try /standup expired without an answer.",
    });
    expect(appBuilderActivityOf(refused("not-repeated"))).toStrictEqual({
      icon: "expired",
      label: "Approval to try /standup expired without an answer.",
    });
    expect(appBuilderActivityOf(storyTryPart({ state: "output-denied" }))).toStrictEqual({
      icon: "denied",
      label: "Approval to try /standup was denied.",
    });
  });

  it("lists only try parts still waiting on an approval, preferring the full part", () => {
    const items = [
      { part: tried(STORY_TRY_ANSWER), partIndex: 0 },
      { part: storyTryPart(), partIndex: 1 },
      { part: storyPart(), partIndex: 2 },
    ] as unknown as ReadonlyArray<IndexedChainPart>;
    const fullParts = new Map([[1, waiting]]) as unknown as ReadonlyMap<number, ChainPart>;

    expect(pendingTryParts(items, fullParts)).toStrictEqual([{ part: waiting, partIndex: 1 }]);
    expect(pendingTryParts(items, new Map())).toStrictEqual([]);
  });

  it("previews the answered block as plain block attrs", () => {
    expect(tryBlockOf(tried(STORY_TRY_ANSWER))).toStrictEqual(Option.some(STORY_TRY_ATTRS));
    expect(tryBlockOf(tried({ ...STORY_TRY_ANSWER, status: "streaming" }))).toStrictEqual(
      Option.some(STORY_TRY_ATTRS),
    );
    expect(
      tryBlockOf(tried({ ...STORY_TRY_ANSWER, block: { ...STORY_TRY_BLOCK, summary: " " } })),
    ).toStrictEqual(Option.some({ ...STORY_TRY_ATTRS, summary: STORY_TRY_ATTRS.title }));
  });

  it("has no block to preview without an answered block", () => {
    expect(tryBlockOf(tried({ ...STORY_TRY_ANSWER, block: undefined }))).toStrictEqual(
      Option.none(),
    );
    expect(tryBlockOf(tried({ status: "failed", reason: "timeout", findings: [] }))).toStrictEqual(
      Option.none(),
    );
    expect(
      tryBlockOf(tried({ ...STORY_TRY_ANSWER, block: { ...STORY_TRY_BLOCK, blockType: "Bad" } })),
    ).toStrictEqual(Option.none());
    expect(tryBlockOf({ ...waiting, output: STORY_TRY_ANSWER })).toStrictEqual(Option.none());
    expect(tryBlockOf({ ...tried(STORY_TRY_ANSWER), type: "tool-ShowAppPreview" })).toStrictEqual(
      Option.none(),
    );
  });
});

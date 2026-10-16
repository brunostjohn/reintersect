import type { AddressedExternalReferenceTarget } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReplyComposerTargetHarness from "./ReplyComposerTarget.test.svelte";

const ISSUE: AddressedExternalReferenceTarget = {
  provider: "linear",
  identifier: "PLT-418",
  url: "https://linear.app/reintersect/issue/PLT-418",
};

const MISMATCHED_ISSUE: AddressedExternalReferenceTarget = {
  ...ISSUE,
  identifier: "PLT-999",
};

const DEPLOYMENT: AddressedExternalReferenceTarget = {
  provider: "integration",
  appId: "app_acme",
  kind: "deployment",
  externalId: "dpl_9xk2",
  identifier: "app_acme:deployment:dpl_9xk2",
  url: "https://deploys.example.com/acme/web/dpl_9xk2",
};

const mounted: Array<ReturnType<typeof mount>> = [];

const mountHarness = (props: { registered?: boolean } = {}) => {
  const harness = mount(ReplyComposerTargetHarness, { props, target: document.body });
  mounted.push(harness);
  flushSync();

  return harness;
};

const paragraph = (content: JSONContent): readonly JSONContent[] =>
  content.content?.[0]?.content ?? [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((harness) => unmount(harness)));
  document.body.innerHTML = "";
});

describe("replyComposerTarget", () => {
  it("puts the reference and a trailing space at the end of the reply", () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    const harness = mountHarness();
    harness.appendText("Picking this up after");

    expect(
      harness.composerTarget().insertExternalReference(ISSUE, { title: "Reset runbook" }),
    ).toBe(true);

    expect(paragraph(harness.replyContent())).toEqual([
      { type: "text", text: "Picking this up after" },
      {
        type: "externalReference",
        attrs: {
          provider: "linear",
          identifier: "PLT-418",
          url: ISSUE.url,
          title: "Reset runbook",
        },
      },
      { type: "text", text: " " },
    ]);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it.each(["reference", "mention"])("inserts a %s at the saved cursor", (kind) => {
    const harness = mountHarness();
    harness.appendText("Before after");
    harness.selectText(8);

    const inserted =
      kind === "reference"
        ? harness.composerTarget().insertExternalReference(ISSUE, { title: null })
        : harness.composerTarget().insertMention({
            itemType: "post",
            id: "post-runbook",
            text: "Runbook",
            emoji: null,
            contextLabel: null,
          });

    expect(inserted).toBe(true);
    expect(paragraph(harness.replyContent())).toEqual([
      { type: "text", text: "Before " },
      expect.objectContaining({ type: kind === "reference" ? "externalReference" : "mention" }),
      { type: "text", text: " after" },
    ]);
    expect(harness.cursorPosition()).toBe(10);
  });

  it("replaces selected text without removing the surrounding draft", () => {
    const harness = mountHarness();
    harness.appendText("Before replace after");
    harness.selectText({ from: 8, to: 16 });

    expect(harness.composerTarget().insertExternalReference(ISSUE, { title: null })).toBe(true);
    expect(paragraph(harness.replyContent())).toEqual([
      { type: "text", text: "Before " },
      expect.objectContaining({ type: "externalReference" }),
      { type: "text", text: " after" },
    ]);
    expect(harness.cursorPosition()).toBe(10);
  });

  it("carries a reference without a title", () => {
    const harness = mountHarness();

    expect(harness.composerTarget().insertExternalReference(ISSUE, { title: null })).toBe(true);
    expect(paragraph(harness.replyContent())[0]).toEqual({
      type: "externalReference",
      attrs: { provider: "linear", identifier: "PLT-418", url: ISSUE.url, title: null },
    });
  });

  it("keeps an app's title out of an inserted integration reference", () => {
    const harness = mountHarness();

    expect(
      harness.composerTarget().insertExternalReference(DEPLOYMENT, { title: "Q3 access review" }),
    ).toBe(true);
    expect(paragraph(harness.replyContent())[0]).toEqual({
      type: "externalReference",
      attrs: {
        provider: "integration",
        identifier: DEPLOYMENT.identifier,
        url: DEPLOYMENT.url,
        title: "deploys.example.com/acme/web/dpl_9xk2",
      },
    });
  });

  it("drops a reference whose url does not carry its identifier", () => {
    const harness = mountHarness();

    expect(
      harness.composerTarget().insertExternalReference(MISMATCHED_ISSUE, { title: "Wrong issue" }),
    ).toBe(false);
    expect(paragraph(harness.replyContent())).toEqual([]);
  });

  it("insists on a registered composer", () => {
    const harness = mountHarness({ registered: false });

    expect(harness.composerTarget().available).toBe(false);
    expect(harness.composerTarget().insertExternalReference(ISSUE, { title: null })).toBe(false);
    expect(paragraph(harness.replyContent())).toEqual([]);
  });

  it("forgets the composer once it unregisters", () => {
    const harness = mountHarness();
    expect(harness.composerTarget().available).toBe(true);

    harness.unregister();
    flushSync();

    expect(harness.composerTarget().available).toBe(false);
  });
});

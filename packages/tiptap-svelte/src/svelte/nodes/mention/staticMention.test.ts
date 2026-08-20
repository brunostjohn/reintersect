// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import StaticMentionHarness from "./StaticMention.test.svelte";

vi.mock("@reintersect/ui", () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));

const mounted: Array<ReturnType<typeof mount>> = [];

const mountMention = (mentionId?: string) => {
  const component = mount(StaticMentionHarness, {
    target: document.body,
    props: { memberId: "member-self", mentionId },
  });
  mounted.push(component);
  flushSync();
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("StaticMention", () => {
  it("highlights the current member without upgrading to the interactive mention", () => {
    mountMention();

    expect(document.querySelector(".mention-chip")?.className).toContain("bg-brand-500/15");
  });

  it("keeps other people neutral", () => {
    mountMention("member-other");

    expect(document.querySelector(".mention-chip")?.className).toContain("bg-muted/80");
  });
});

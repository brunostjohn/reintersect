// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import StaticMentionHarness from "./StaticMention.test.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { default: BlobatarAvatar } = await import("./BlobatarAvatarStub.test.svelte");

    return {
      BlobatarAvatar,
      cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    };
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/components/BlobatarAvatar", async () => ({
  default: (await uiStubs()).BlobatarAvatar,
}));

const mounted: Array<ReturnType<typeof mount>> = [];

interface MentionOptions {
  mentionId?: string;
  text?: string;
  itemType?: string;
  emoji?: string;
  contextLabel?: string;
}

const mountMention = (options: MentionOptions = {}) => {
  const component = mount(StaticMentionHarness, {
    target: document.body,
    props: { memberId: "member-self", ...options },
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

    const chip = document.querySelector(".mention-chip");

    expect(chip?.tagName).toBe("A");
    expect(chip?.classList).toContain("notiptap");
    expect(chip?.getAttribute("href")).toBeNull();
    expect(chip?.getAttribute("draggable")).toBe("false");
    expect(chip?.className).toContain("bg-brand-500/15");
  });

  it("keeps other people neutral", () => {
    mountMention({ mentionId: "member-other" });

    expect(document.querySelector(".mention-chip")?.className).toContain("bg-muted/80");
  });

  it("renders a compact post title while retaining full static context", () => {
    const title =
      "A deliberately long post title that demonstrates how static post mentions stay compact without discarding their complete title";
    mountMention({
      mentionId: "post-1",
      text: title,
      itemType: "post",
      emoji: "🧭",
      contextLabel: "Product Circle",
    });

    const chip = document.querySelector<HTMLElement>(".mention-chip");
    const titleElement = Array.from(chip?.querySelectorAll("span") ?? []).find(
      (element) => element.textContent === title,
    );

    expect(chip?.textContent).toContain("🧭");
    expect(chip?.textContent).toContain(title);
    expect(chip?.textContent).not.toContain("Product Circle");
    expect(chip?.querySelector("svg")).toBeNull();
    expect(titleElement?.className).toContain("max-w-[60ch]");
    expect(titleElement?.className).toContain("truncate");
    expect(chip?.querySelector("[role='img']")?.getAttribute("aria-label")).toBe(
      `Conversation mention: Product Circle, ${title}`,
    );
    expect(chip?.dataset.mentionContext).toBe("Product Circle");
    expect(chip?.dataset.text).toBe(title);
  });

  it("seeds the agent conversation blobatar with the conversation id", () => {
    mountMention({
      mentionId: "conversation-1",
      text: "Pricing rethink",
      itemType: "agentConversation",
    });

    const blobatar = document.querySelector<HTMLElement>("[data-testid='blobatar']");

    expect(blobatar?.dataset.blobatarSeed).toBe("conversation-1");
    expect(blobatar?.className).toContain("size-3.5");
    expect(document.querySelector(".mention-chip")?.textContent).toContain("Pricing rethink");
  });

  it("shows an app mention as its name next to the square app mark when the icon is unknown", () => {
    mountMention({ mentionId: "install-1", text: "Acme Deploys", itemType: "app" });

    const chip = document.querySelector<HTMLElement>(".mention-chip");
    const mark = chip?.querySelector<HTMLElement>("[data-app-mark='fallback']");

    expect(chip?.dataset.mentionType).toBe("app");
    expect(chip?.textContent).toContain("Acme Deploys");
    expect(mark?.className).toContain("rounded-[3px]");
    expect(mark?.className).toContain("size-3.5");
  });
});

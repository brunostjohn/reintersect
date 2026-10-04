// @vitest-environment jsdom

import type { GranolaReferenceDetails, LinearCycleDetails } from "@reintersect/effect/schema";
import { connectorResourceStateOf } from "@reintersect/effect/schema";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  connectorRecordOf,
  LINEAR_CYCLE_DETAILS,
  placeholderRecordOf,
  LINEAR_PROJECT_DETAILS as project,
} from "./connectorRecordFixtures";
import Harness from "./Harness.test.svelte";

vi.mock("runed", async (importOriginal) => ({
  ...(await importOriginal<typeof import("runed")>()),
  useResizeObserver: () => undefined,
}));

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { referenceUiStub } = await import(
      "#svelte/nodes/externalReference/__test__/referenceUiStub.ts"
    );

    return referenceUiStub(() => false);
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const noteId = "3f0a8b6e-2c91-4d55-9a17-6b2e5d3c8f40";
const noteUrl = `https://notes.granola.ai/d/${noteId}`;

const note: GranolaReferenceDetails = {
  provider: "granola",
  identifier: noteId,
  url: noteUrl,
  title: "Weekly product sync",
  description:
    "## Decisions\n\n- Composer fix ships today\n  - Mobile drafts land first\n- Rollout order holds",
  calendarTitle: "Product weekly",
  folderNames: ["Product", "Leadership"],
  attendees: [
    { name: "Ada Lovelace", email: "ada@reintersect.com" },
    { name: "Grace Hopper", email: "grace@acme.com" },
    { name: "Alan Turing", email: "alan@acme.com" },
    { name: "Katherine Johnson", email: "katherine@acme.com" },
    { name: "Barbara Liskov", email: "barbara@acme.com" },
    { name: "Margaret Hamilton", email: "margaret@acme.com" },
    { name: "Donald Knuth", email: "donald@acme.com" },
  ],
  startedAt: "2026-09-18T09:00:00.000Z",
  durationMinutes: 45,
  transcriptAvailable: true,
};

const cycle: LinearCycleDetails = {
  ...LINEAR_CYCLE_DETAILS,
  name: "Composer polish",
  startsAt: new Date(2026, 8, 1).toISOString(),
  endsAt: new Date(2026, 8, 15).toISOString(),
};

const workspaces = { count: 0 };

const nextWorkspace = () => {
  workspaces.count += 1;

  return `granola-workspace-${workspaces.count}`;
};

const adapter = (settingsHref: string | null = "/settings/workspace/integrations") => ({
  resolve: vi.fn(async () => note),
  settingsHref: () => settingsHref ?? undefined,
  accountSettingsHref: () => undefined,
  scopeKey: () => "workspace-1",
});

const openChip = () => {
  document.querySelector("a")?.dispatchEvent(new FocusEvent("focus"));
  flushSync();
};

describe("Granola references", () => {
  it("shows the note the record carries and its meeting card", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf(note),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();

    const chip = document.querySelector("a");
    expect(chip?.textContent?.trim()).toBe("Weekly product sync");
    expect(chip?.getAttribute("aria-label")).toBe(`Granola note: ${noteId}, Weekly product sync`);

    openChip();

    const card = document.body.textContent ?? "";
    expect(card).toContain("Product weekly");
    expect(card).toContain("Sep 18");
    expect(card).toContain("45m");
    expect(card).toContain("Ada Lovelace, Grace Hopper");
    expect(card).toContain("+3");
    expect(card).toContain("Leadership");
    expect(card).toContain("Transcript");
    expect(card).toContain("Open in Granola");
    expect(card).not.toContain("by ");
    expect(document.querySelector(`a[href="${noteUrl}"]`)).not.toBeNull();
  });

  it("keeps the calendar title in the header only when it differs from the note title", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf(note),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();
    openChip();

    expect(document.body.textContent).toContain("Product weekly");

    document.body.replaceChildren();
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf({ ...note, calendarTitle: " Weekly product sync " }),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();
    openChip();

    const card = document.body.textContent ?? "";
    expect(card).toContain("Granola");
    expect(card.match(/Weekly product sync/gu) ?? []).toHaveLength(2);
  });

  it("keeps the heading and the nested bullets the summary was written with", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf(note),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();
    openChip();

    const heading = document.querySelector("p.font-semibold");
    expect(heading?.textContent?.trim()).toBe("Decisions");

    const nested = Array.from(document.querySelectorAll<HTMLElement>("p[style*='margin-left']"));
    expect(nested.map((line) => line.textContent?.trim())).toContain("Mobile drafts land first");
    expect(nested.some((line) => line.style.marginLeft === "13px")).toBe(true);
  });

  it("seeds each attendee avatar, on a workspace member when the email matches", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf(note),
          members: [
            {
              id: "member-ada",
              user: {
                email: "ada@reintersect.com",
                firstName: "Ada",
                image: "ada.png",
                lastName: "Lovelace",
                name: "Ada Lovelace",
              },
            },
          ],
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();
    openChip();

    const avatars = Array.from(document.querySelectorAll<HTMLElement>("[data-testid='facehash']"));
    expect(avatars).toHaveLength(4);
    expect(avatars[0]?.dataset.facehashSeed).toBe("member-ada");
    expect(avatars[0]?.dataset.facehashImage).toBe("https://cdn.test/ada.png");
    expect(avatars[1]?.dataset.facehashSeed).toBe("grace@acme.com");
    expect(avatars[1]?.className).toContain("ring-primary-foreground");
    expect(avatars[1]?.parentElement?.className).toContain("-space-x-1.5");
    expect(document.body.textContent).not.toContain("acme.com");
  });

  it("renders no people, folders or transcript row when the note carries none", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf({
            ...note,
            attendees: [],
            folderNames: [],
            transcriptAvailable: false,
          }),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();
    openChip();

    const card = document.body.textContent ?? "";
    expect(document.querySelector("[data-testid='facehash']")).toBeNull();
    expect(card).not.toContain("Transcript");
    expect(card).not.toContain("Leadership");
    expect(card).toContain("Open in Granola");
  });

  it("names an owner who did not attend, and stays quiet about one who did", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf({ ...note, ownerName: "Oat Benson" }),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();
    openChip();

    expect(document.body.textContent).toContain("by Oat Benson");

    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf({ ...note, ownerName: "Ada Lovelace" }),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();

    expect(document.body.textContent).not.toContain("by Ada Lovelace");
  });

  it("says a removed note is gone and points admins at settings", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf(note, { goneAt: Date.now() }),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();

    expect(document.querySelector("span.line-through")?.textContent).toBe("Weekly product sync");
    openChip();

    expect(document.body.textContent).toContain("This note is no longer available.");
    expect(document.body.textContent).toContain("Check Granola in workspace settings");
    expect(document.querySelector('a[href="/settings/workspace/integrations"]')).not.toBeNull();
  });

  it("hides the settings recovery from members without workspace access", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(null),
          orgId: nextWorkspace(),
          row: connectorRecordOf(note, { goneAt: Date.now() }),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();
    openChip();

    expect(document.body.textContent).toContain("This note is no longer available.");
    expect(document.body.textContent).not.toContain("Check Granola in workspace settings");
  });

  it("keeps a placeholder note on the title the node carries", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: placeholderRecordOf(note),
          interactive: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: "Weekly product sync",
        },
      }),
    );
    flushSync();

    expect(document.querySelector("a")?.textContent?.trim()).toBe("Weekly product sync");
    openChip();

    expect(document.body.textContent).toContain("Fetching from Granola");
    expect(document.body.textContent).not.toContain("We don’t have the details");
  });

  it("falls back to a plain note label when the node carries no title", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          interactive: true,
          complete: true,
          provider: "granola",
          identifier: noteId,
          url: noteUrl,
          title: null,
        },
      }),
    );
    flushSync();

    expect(document.querySelector("a")?.textContent?.trim()).toBe("Granola note");
  });
});

describe("Linear project and cycle references", () => {
  it("renders a project card with its state, progress, dates and lead", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf(project),
          interactive: true,
          provider: "linear",
          identifier: "mobile-reliability-9f2a1c",
          url: project.url,
          title: "Mobile reliability",
        },
      }),
    );
    flushSync();

    const chip = document.querySelector("a");
    expect(chip?.getAttribute("aria-label")).toContain("Linear project:");
    expect(chip?.textContent).toContain("Mobile reliability");
    expect(chip?.textContent).toContain(connectorResourceStateOf(connectorRecordOf(project)).label);

    openChip();

    const card = document.body.textContent ?? "";
    expect(card).toContain("Project");
    expect(card).toContain("Started");
    expect(card).toContain("42% done");
    expect(card).toContain("Sep 1 to Oct 15");
    expect(card).toContain("Jordan Lee");
    expect(card).toContain("18 issues");
  });

  it("renders a cycle card with its team, dates and completion", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          adapter: adapter(),
          orgId: nextWorkspace(),
          row: connectorRecordOf(cycle),
          interactive: true,
          provider: "linear",
          identifier: "REI-12",
          url: cycle.url ?? "",
          title: "Composer polish",
        },
      }),
    );
    flushSync();

    const chip = document.querySelector("a");
    expect(chip?.getAttribute("aria-label")).toContain("Linear cycle:");
    expect(chip?.textContent).toContain(connectorResourceStateOf(connectorRecordOf(cycle)).label);

    openChip();

    const card = document.body.textContent ?? "";
    expect(card).toContain("Cycle");
    expect(card).toContain("Reintersect");
    expect(card).toContain("Sep 1 to Sep 15");
    expect(card).toContain("60% done");
    expect(card).toContain("12 of 20 closed");
  });

  it("names an untitled cycle by its team and number on the chip and the card", () => {
    mounted.push(
      mount(Harness, {
        target: document.body,
        props: {
          orgId: nextWorkspace(),
          interactive: true,
          provider: "linear",
          identifier: "CUS-1",
          url: "https://linear.app/acme/team/CUS/cycle/1",
          title: null,
        },
      }),
    );
    flushSync();

    expect(document.querySelector("a")?.textContent?.trim()).toBe("CUS cycle 1");

    openChip();

    const card = document.body.textContent ?? "";
    expect(card).toContain("CUS cycle 1");
    expect(card).toContain("We don’t have the details for this cycle yet.");
    expect(card).not.toContain("this issue yet");
  });
});

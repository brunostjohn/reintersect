import type { ComponentProps } from "svelte";
import { flushSync, mount, tick, unmount } from "svelte";
import { expect, test, vi } from "vitest";
import { COMPLETE } from "$lib/components/agents/storyZero";
import {
  STORY_ALEX_IDENTITY,
  STORY_CALL_RELATIONSHIPS,
  STORY_NO_RELATIONSHIPS,
} from "$lib/components/calls/relationships/relationshipFixtures";
import {
  AGENT_PARTICIPANT,
  GUEST_PARTICIPANT,
  makeParticipant,
  makeParticipants,
} from "$lib/components/calls/stories/fixtures";
import PeopleTab from "./PeopleTab.test.svelte";

const capture = vi.hoisted(() => vi.fn());

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));

vi.mock("$lib/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/hooks")>()),
  useMemoryExtrasFeature: () => ({ current: true, resolved: true }),
}));

type PeopleTabProps = ComponentProps<typeof PeopleTab>;

const VIEWER_ZONE = new Intl.DateTimeFormat().resolvedOptions().timeZone;

interface ZeroFixture {
  readonly facts?: Readonly<Record<string, readonly string[]>>;
  readonly timeZones?: Readonly<Record<string, string>>;
}

const zeroFor =
  ({ facts = {}, timeZones = {} }: ZeroFixture): PeopleTabProps["zeroView"] =>
  (queryName, args) => {
    if (queryName === "people.person") {
      const { memberId } = args as { memberId: string };

      return {
        current: { id: memberId, timeZone: timeZones[memberId] ?? VIEWER_ZONE, user: null },
        details: COMPLETE,
      };
    }

    if (queryName === "memories.entityFacts") {
      const { id } = args as { id: string };

      return {
        current: (facts[id] ?? []).map((text, index) => ({
          id: `${id}-${index}`,
          text,
          createdAt: Date.now() - 60_000,
        })),
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  };

const baseProps = (overrides: Partial<PeopleTabProps> = {}): PeopleTabProps => ({
  participants: [...makeParticipants(2), GUEST_PARTICIPANT],
  pinnedIdentity: null,
  presenterIdentity: null,
  onPin: vi.fn(),
  viewer: "member",
  zeroView: zeroFor({}),
  ...overrides,
});

const render = async (props: PeopleTabProps, check: (target: HTMLElement) => unknown) => {
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(PeopleTab, { target, props });
  flushSync();

  try {
    await check(target);
  } finally {
    await unmount(component);
    target.remove();
  }
};

const button = (target: HTMLElement, label: string) =>
  target.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

const openCard = async (target: HTMLElement, name: string) => {
  button(target, `${name} details`)?.click();
  flushSync();
  await tick();

  return document.querySelector(`[role="dialog"][aria-label="${name} details"]`);
};

test("shows every pin control without hovering", async () => {
  await render(baseProps(), (target) => {
    const pins = target.querySelectorAll<HTMLButtonElement>("button[aria-label^='Pin ']");

    expect(pins).toHaveLength(3);
    for (const pin of pins) expect(pin.className).not.toMatch(/opacity-0/u);
  });
});

test("pins an unpinned person and unpins the pinned one", async () => {
  const onPin = vi.fn();

  await render(baseProps({ pinnedIdentity: "member:story-1", onPin }), (target) => {
    const pinned = button(target, "Unpin Grace Hopper");

    expect(pinned?.getAttribute("aria-pressed")).toBe("true");
    expect(button(target, "Pin Ada Lovelace")?.getAttribute("aria-pressed")).toBe("false");

    pinned?.click();
    button(target, "Pin Priya from Northwind")?.click();

    expect(onPin.mock.calls).toEqual([[null], ["guest:visitor"]]);
  });
});

test("labels you and guests and keeps the media state glyphs", async () => {
  await render(baseProps(), (target) => {
    expect(target.textContent).toContain("You");
    expect(target.textContent).toContain("Guest");
    expect(target.querySelectorAll("[aria-label='Microphone on']")).toHaveLength(3);
    expect(target.querySelectorAll("[aria-label='Camera off']")).toHaveLength(3);
  });
});

test("says so when nobody is in the call", async () => {
  await render(baseProps({ participants: [] }), (target) => {
    expect(target.querySelector("ul")).toBeNull();
    expect(target.textContent).toContain("Nobody's here yet…");
  });
});

test("gives members a details trigger and keeps guests and agents flat", async () => {
  const participants = [...makeParticipants(2), GUEST_PARTICIPANT, AGENT_PARTICIPANT];

  await render(baseProps({ participants }), (target) => {
    expect(button(target, "Ada Lovelace details")).not.toBeNull();
    expect(button(target, "Grace Hopper details")).not.toBeNull();
    expect(button(target, "Priya from Northwind details")).toBeNull();
    expect(button(target, "Notetaker details")).toBeNull();
  });
});

test("a guest viewer gets no details triggers", async () => {
  await render(baseProps({ viewer: "guest" }), (target) => {
    expect(target.querySelectorAll("button[aria-label$=' details']")).toHaveLength(0);
  });
});

test("opens the card when memory knows something about the person", async () => {
  capture.mockClear();
  const zeroView = zeroFor({ facts: { "story-1": ["Owns the pricing page"] } });

  await render(baseProps({ zeroView }), async (target) => {
    const card = await openCard(target, "Grace Hopper");

    expect(card?.textContent).toContain("Owns the pricing page");
    expect(capture).toHaveBeenCalledWith("mention_memory_facts_shown", {
      entity_kind: "member",
      fact_count: 1,
    });
  });
});

test("opens the card with only a local time when the zone differs", async () => {
  const away = VIEWER_ZONE === "Asia/Tokyo" ? "America/Los_Angeles" : "Asia/Tokyo";
  const zeroView = zeroFor({ timeZones: { "story-1": away } });

  await render(baseProps({ zeroView }), async (target) => {
    const card = await openCard(target, "Grace Hopper");

    expect(card?.querySelector("time[title='Local time']")).not.toBeNull();
  });
});

test("never opens an empty card", async () => {
  await render(baseProps(), async (target) => {
    expect(await openCard(target, "Grace Hopper")).toBeNull();
    expect(button(target, "Grace Hopper details")?.getAttribute("aria-expanded")).toBe("false");
  });
});

const ALEX = makeParticipant({
  identity: STORY_ALEX_IDENTITY,
  name: "Alex Kim",
  kind: "guest",
  memberId: null,
});

test("opens a guest card with what the circle knows, for members only", async () => {
  capture.mockClear();

  const props = baseProps({
    participants: [...makeParticipants(2), ALEX],
    relationships: STORY_CALL_RELATIONSHIPS,
  });

  await render(props, async (target) => {
    const card = await vi.waitFor(async () => {
      const opened = await openCard(target, "Alex Kim");

      expect(opened).not.toBeNull();

      return opened;
    });

    expect(card?.textContent).toContain("You've talked to Alex once");
    expect(card?.textContent).toContain("Grace has talked to Alex 3 times");
    expect(card?.textContent).toContain("They owe you");
    expect(card?.textContent).toContain("Northwind");
    expect(capture).toHaveBeenCalledWith("call_person_card_opened", {
      call_id: "call-story",
      kind: "guest",
    });
  });

  await render({ ...props, viewer: "guest" }, (target) => {
    expect(button(target, "Alex Kim details")).toBeNull();
  });
});

test("never opens a card for a guest the circle has not met", async () => {
  const props = baseProps({
    participants: [...makeParticipants(2), ALEX],
    relationships: STORY_NO_RELATIONSHIPS,
  });

  await render(props, async (target) => {
    await tick();

    expect(await openCard(target, "Alex Kim")).toBeNull();
    expect(button(target, "Alex Kim details")?.getAttribute("aria-expanded")).toBe("false");
  });
});

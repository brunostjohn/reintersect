import { flushSync, mount, unmount } from "svelte";
import { afterEach, expect, it, vi } from "vitest";
import { ECHO_FIXTURES } from "$lib/components/calls/echo/echoFixtures";
import { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
import StageLiveTestHost from "./StageLive.test.svelte";

HTMLElement.prototype.animate = () => ({ cancel: vi.fn() }) as never;

const MINUTE = 60_000;

const mounted: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const dispose of mounted.splice(0)) await dispose();
});

it("reports the catch-up once and keeps it up through the press that brought the member back", () => {
  const now = Date.now();
  const origin = now - 30 * MINUTE;
  const room = new FakeCallRoom({
    listener: "listening",
    timelineOriginMs: origin,
    away: { untilMs: now + 5 * MINUTE, sinceMs: now - 5 * MINUTE },
    items: [
      {
        id: "call-1_agreement_4",
        kind: "agreement",
        status: "open",
        text: "Ship the annual toggle on Thursday",
        quote: "Let's ship the annual toggle on Thursday.",
        seq: 4,
        atMs: now - 2 * MINUTE - origin,
        speakerIdentity: "member:m2",
        speakerName: "Grace Hopper",
        ownerParticipantId: null,
        ownerIdentity: null,
        ownerName: null,
        ownerMemberId: null,
        addresseeMemberId: null,
        addresseeName: null,
        reachesAt: null,
        createdAt: now - 2 * MINUTE,
      },
    ],
  });
  const onCatchUpShown = vi.fn();
  const target = document.createElement("div");
  const outside = document.createElement("button");

  document.body.append(target, outside);

  const component = mount(StageLiveTestHost, { target, props: { room, onCatchUpShown } });

  flushSync();
  mounted.push(async () => {
    await unmount(component);
    target.remove();
    outside.remove();
  });

  outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  flushSync();

  expect(room.returnedCatchUp).not.toBeNull();
  expect(target.textContent).toContain("Ship the annual toggle on Thursday");
  expect(onCatchUpShown).toHaveBeenCalledTimes(1);
  expect(onCatchUpShown).toHaveBeenCalledWith(1);
});

const showMissingEcho = (writable: boolean) => {
  const room = new FakeCallRoom({ listener: "listening" });
  const target = document.createElement("div");

  document.body.append(target);

  const component = mount(StageLiveTestHost, {
    target,
    props: { room, onCatchUpShown: vi.fn(), writable },
  });

  flushSync();
  mounted.push(async () => {
    await unmount(component);
    target.remove();
  });

  room.pushEcho(ECHO_FIXTURES.missing);
  flushSync();

  return target;
};

it("offers to ask a missing owner to join", () => {
  const target = showMissingEcho(true);

  expect(target.textContent).toContain("Nadia owns billing and isn't here");
  expect(
    [...target.querySelectorAll("button")].some((button) =>
      button.textContent?.includes("Ask them to join"),
    ),
  ).toBe(true);
});

it("shows the missing owner without the ask in a read-only connected copy", () => {
  const target = showMissingEcho(false);

  expect(target.textContent).toContain("Nadia owns billing and isn't here");
  expect(target.textContent).not.toContain("Ask them to join");
});

it("says who asked for a request on the stage line instead of a date", () => {
  const room = new FakeCallRoom({ listener: "listening" });
  const target = document.createElement("div");

  document.body.append(target);

  const component = mount(StageLiveTestHost, { target, props: { room, onCatchUpShown: vi.fn() } });

  flushSync();
  mounted.push(async () => {
    await unmount(component);
    target.remove();
  });

  room.pushEcho(ECHO_FIXTURES.request);
  flushSync();

  expect(target.textContent).toContain("Get the Q2 numbers");
  expect(target.textContent).toContain("Grace asked");
  expect(target.querySelector("time")).toBeNull();
});

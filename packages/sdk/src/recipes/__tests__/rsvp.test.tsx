import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp } from "@reintersect/sdk/app";
import { createReintersectApp as createEffectApp } from "@reintersect/sdk/effect/app";
import { rsvp as effectRsvp } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { rsvp } from "@reintersect/sdk/recipes";
import { createTestHost, findNodes, testViewer, textOf } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockValidator } from "#testing/__tests__/validator";

const Dinner = rsvp({ type: "team-dinner" });
const app = createReintersectApp({ name: "Events" }).addBlock(Dinner);

const organizer = testViewer("Ada");
const grace = testViewer("Grace");
const olu = testViewer("Olu");

const event = {
  title: "Team dinner",
  startsAt: "2026-10-09T18:30:00Z",
  location: "Dublin",
  capacity: 2,
};

const makeHost = () => createTestHost(app, { actor: organizer, validator: blockValidator });

describe("rsvp recipe", () => {
  it("counts answers through the onChange tally", async () => {
    const host = makeHost();
    const block = await host.insert(Dinner, event);

    await host.as(grace).vote(block, "rsvp", "going");
    const counted = await host.as(olu).vote(block, "rsvp", "maybe");

    expect(counted.state).toEqual({ going: 1, maybe: 1, declined: 0, closed: false });
    expect(counted.tree.attrs.summary).toBe("Team dinner: 1 going, 1 maybe");
    expect(findNodes(counted.tree, "uiProgress")[0]?.attrs).toMatchObject({
      label: "Spots taken",
      value: 1,
      max: 2,
    });
  });

  it("shows the declined count and close control to the organizer only", async () => {
    const host = makeHost();
    const block = await host.insert(Dinner, event);

    await host.as(grace).vote(block, "rsvp", "declined");

    expect(textOf(await host.visible(block))).toContain("Can't go: 1");
    expect(textOf(await host.as(grace).visible(block))).not.toContain("Close RSVPs");
    expect(textOf(await host.as(grace).visible(block))).not.toContain("Only you can see this");
  });

  it("flags a full event", async () => {
    const host = makeHost();
    const block = await host.insert(Dinner, event);

    await host.as(grace).vote(block, "rsvp", "going");
    const full = await host.as(olu).vote(block, "rsvp", "going");

    expect(findNodes(full.tree, "uiCallout")[0]?.attrs).toMatchObject({ tone: "warning" });
    expect(textOf(full.tree)).toContain("This event is full.");
  });

  it("closes with the headcount and stops taking answers", async () => {
    const host = makeHost();
    const block = await host.insert(Dinner, event);

    await host.as(grace).vote(block, "rsvp", "going");
    const closed = await host.press(block, "Close RSVPs");

    expect(closed.final).toEqual({ summary: "1 going, 0 maybe" });
    await expect(host.as(olu).vote(block, "rsvp", "going")).rejects.toMatchObject({
      _tag: "ReintersectTestBlockFinalError",
    });
  });
});

const EffectDinner = effectRsvp({ type: "team-dinner", labels: { going: "Count me in" } });
const effectApp = createEffectApp({ name: "Events" }).addBlock(EffectDinner);

describe("rsvp recipe (Effect)", () => {
  it.effect("tallies through the Effect family", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(EffectDinner, { title: "Offsite" });
      const counted = yield* host.as(grace).vote(block, "rsvp", "going");

      expect(counted.state).toMatchObject({ going: 1 });
      expect(textOf(counted.tree)).toContain("Count me in");
    }).pipe(Effect.provide(ReintersectTestHost.layer(effectApp, { validator: blockValidator }))),
  );
});

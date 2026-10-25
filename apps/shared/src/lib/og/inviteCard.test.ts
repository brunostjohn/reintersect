import type { RecapCardImages } from "./types";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { rsvpWire } from "$lib/server/rsvpWireFixture";
import { inviteCard } from "./inviteCard";

const NO_IMAGES: RecapCardImages = { photos: new Map(), logo: null };

const ADA_PHOTO = "data:image/jpeg;base64,/9j/";

describe("inviteCard", () => {
  it("puts the inviter's face in the heart of the mark and the time in UTC", () => {
    const card = inviteCard(rsvpWire({}), {
      photos: new Map([["member-ada", ADA_PHOTO]]),
      logo: null,
    });

    expect(card).toMatchObject({
      title: "Importer launch plan",
      headline: "Ada Lovelace invited you",
      workspace: { logo: null, initial: "A" },
      workspaceName: "Acme",
      facts: "Wed, Sep 30 · 3:00 PM UTC",
    });
    expect(card).not.toHaveProperty("circle");
    expect(Array.filter(card.dots, ({ face }) => face !== null)).toEqual([
      expect.objectContaining({
        key: "centre",
        accent: true,
        face: { kind: "photo", key: "member-ada", src: ADA_PHOTO },
      }),
    ]);
  });

  it("draws the inviter's generated face when there's no photo", () => {
    const centre = inviteCard(rsvpWire({}), NO_IMAGES).dots.find(({ key }) => key === "centre");

    expect(centre?.face).toMatchObject({ kind: "facehash", key: "member-ada", initials: "AL" });
  });

  it.each([
    { wire: rsvpWire({ status: "live", closed: true }), headline: "This meeting has started" },
    { wire: rsvpWire({ status: "ended", closed: true }), headline: "This meeting has ended" },
    { wire: rsvpWire({ closed: true }), headline: "This meeting was cancelled" },
  ])("says so when the invite has closed: $headline", ({ wire, headline }) => {
    expect(inviteCard(wire, NO_IMAGES).headline).toBe(headline);
  });

  it("leaves the time out when the call has none", () => {
    const wire = rsvpWire({});
    const unscheduled = { ...wire, call: { ...wire.call, scheduledFor: null } };

    expect(inviteCard(unscheduled, NO_IMAGES).facts).toBeNull();
  });
});

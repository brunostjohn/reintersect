import type { RecapCardImages, RecapCardParticipant } from "./types";
import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
import { guestRecapFixture, RECAP_SUMMARY_FIXTURES } from "@reintersect/recap-svelte/fixtures";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { recapCard, recapCardPeople } from "./recapCard";

const NO_IMAGES: RecapCardImages = { photos: new Map(), logo: null };

const ADA_PHOTO = "data:image/jpeg;base64,/9j/";

const LOGO = "data:image/png;base64,iVBORw0KGgo=";

const participant = (id: string, overrides: Partial<RecapCardParticipant> = {}) => ({
  id,
  name: `Person ${id}`,
  kind: "member" as const,
  image: null,
  imageTransformedAt: null,
  joined: true,
  handle: null,
  ...overrides,
});

const facesOf = (card: ReturnType<typeof recapCard>) =>
  Array.map(card.dots, ({ key, face }) => [key, face?.key ?? null] as const);

describe("recapCard", () => {
  it("puts the call's people in the mark, from its centre outwards", () => {
    const card = recapCard(guestRecapFixture(), {
      photos: new Map([["ada", ADA_PHOTO]]),
      logo: LOGO,
    });

    expect(card).toMatchObject({
      title: "Importer launch plan",
      headline: "The importer launches Thursday at ten percent",
      workspace: { logo: LOGO, initial: "A" },
      workspaceName: "Acme",
      facts: "Sep 22 · 24 min · 2 agreed",
    });
    expect(card).not.toHaveProperty("circle");
    expect(facesOf(card)).toEqual([
      ["top", null],
      ["upper-left", null],
      ["upper-right", null],
      ["centre", "ada"],
      ["inner-left", "sam"],
      ["inner-right", "priya"],
      ["lower-left", null],
      ["middle", null],
      ["lower-right", null],
      ["bottom", null],
    ]);
    expect(Array.filter(card.dots, ({ accent }) => accent)).toEqual([
      expect.objectContaining({ key: "centre" }),
    ]);
  });

  it("uses the photo when there is one and the generated face otherwise", () => {
    const card = recapCard(guestRecapFixture(), {
      photos: new Map([["ada", ADA_PHOTO]]),
      logo: null,
    });
    const faces = Array.filterMap(card.dots, ({ face }) => Option.fromNullable(face));

    expect(faces).toEqual([
      { kind: "photo", key: "ada", src: ADA_PHOTO },
      expect.objectContaining({
        kind: "facehash",
        key: "sam",
        initials: "SO",
        src: expect.stringMatching(/^data:image\/svg\+xml;base64,/u),
      }),
      expect.objectContaining({ kind: "facehash", key: "priya", initials: "PS" }),
    ]);
  });

  it("falls back to the workspace initial, an untitled call name and the facts it knows", () => {
    const recap = guestRecapFixture();
    const card = recapCard(
      {
        ...recap,
        call: { ...recap.call, title: "  ", startedAt: null, durationSeconds: null },
        summary: { ...recap.summary, headline: " ", topics: [] },
      },
      NO_IMAGES,
    );

    expect(card).toMatchObject({
      title: "Meeting with Acme",
      headline: null,
      workspace: {
        logo: null,
        initial: "A",
        color: getColor(DEFAULT_COLORS, stringHash("Acme") % DEFAULT_COLORS.length),
      },
      facts: "3 next steps",
    });
    expect(
      recapCard({ ...recap, summary: { ...recap.summary, topics: [], nextSteps: [] } }, NO_IMAGES)
        .facts,
    ).toBe("Sep 22 · 24 min");
  });

  it("counts the section the call's purpose leads with, or its topics", () => {
    const recap = guestRecapFixture({ summary: RECAP_SUMMARY_FIXTURES.assess });
    const notesOnly = guestRecapFixture({ summary: RECAP_SUMMARY_FIXTURES.notesOnly });

    expect(recapCard(recap, NO_IMAGES).facts).toBe("Sep 22 · 24 min · 3 offer terms");
    expect(recapCard(notesOnly, NO_IMAGES).facts).toBe("Sep 22 · 24 min · 2 topics");
  });

  it("leaves nine rings around a call's only person", () => {
    const recap = guestRecapFixture();
    const card = recapCard({ ...recap, participants: [participant("solo")] }, NO_IMAGES);

    expect(Array.filter(card.dots, ({ face }) => face === null)).toHaveLength(9);
    expect(card.dots.find(({ key }) => key === "centre")?.face?.key).toBe("solo");
  });
});

describe("recapCardPeople", () => {
  it("keeps the first ten people who joined, never agents", () => {
    const people = recapCardPeople([
      participant("agent", { kind: "agent" }),
      participant("no-show", { joined: false }),
      participant("guest", { kind: "guest" }),
      ...Array.makeBy(12, (index) => participant(`member-${index}`)),
    ]);

    expect(Array.map(people, ({ id }) => id)).toEqual([
      "guest",
      ...Array.makeBy(9, (index) => `member-${index}`),
    ]);
  });
});

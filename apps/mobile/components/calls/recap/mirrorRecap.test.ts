/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { mirrorRecap, mirrorRecapStatus } from "./mirrorRecap";

const person = {
  key: "p-fabia",
  identity: null,
  kind: "external" as const,
  actorId: null,
  name: "Fabia Becaus",
  workspaceName: "Sandbox",
  avatarUrl: null,
  present: false,
  joined: true,
  invited: false,
  rsvp: null,
  handle: "g1",
};

const MIRROR = {
  status: "ended" as const,
  processingStatus: "ready" as const,
  recapDeletedAt: null,
  people: [person, { ...person, key: "p-left", joined: false, handle: null }],
  summary: null,
  startedAt: 1,
  durationSeconds: 2040,
  degraded: true,
  degradedGapMinutes: 4,
};

it("maps a mirror's processing to the recap status the web shows", () => {
  expect(mirrorRecapStatus({ ...MIRROR, status: "live" })).toBe("open");
  expect(mirrorRecapStatus({ ...MIRROR, recapDeletedAt: 5 })).toBe("deleted");
  expect(mirrorRecapStatus({ ...MIRROR, processingStatus: "pending" })).toBe("transcribing");
  expect(mirrorRecapStatus(MIRROR)).toBe("ready");
});

it("resolves summary handles and lists only joined people", () => {
  const recap = mirrorRecap(MIRROR);

  expect([...recap.handles.keys()]).toEqual(["g1"]);
  expect(recap.facts.people.map(({ id }) => id)).toEqual(["p-fabia"]);
  expect(recap.facts.degradedGapMinutes).toBe(4);
  expect(recap.summary).toBeNull();
});

const SUMMARY = {
  headline: "Pricing ships Thursday",
  overview: { text: "The page ships Thursday.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [
    { text: "Send the final copy.", owner: "g1", due: null, cites: ["s1"] },
    { text: "Book the launch room.", owner: "g2", due: null, cites: ["s2"] },
    { text: "Draft the note.", owner: null, due: null, cites: ["s3"] },
  ],
  topics: [],
};

it("marks the next steps a guessed voice owns as probable", () => {
  const guessed = { ...person, key: "p-dana", name: "Dana Okafor", handle: "g2", probable: true };
  const recap = mirrorRecap({ ...MIRROR, people: [person, guessed], summary: SUMMARY });

  expect([...recap.probable]).toEqual(["n:1"]);
});

it("keeps every next step plain on a mirror written before guesses were flagged", () => {
  const recap = mirrorRecap({ ...MIRROR, summary: SUMMARY });

  expect(recap.summary?.nextSteps).toHaveLength(3);
  expect([...recap.probable]).toEqual([]);
});

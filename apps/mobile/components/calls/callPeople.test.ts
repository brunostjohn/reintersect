/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { m } from "@reintersect/copy/messages";
import { participantName } from "./callPeople";

const external = (actor: { displayName: string; externalWorkspaceName: string | null }) =>
  ({
    id: "participant-fabia",
    kind: "external",
    guestName: null,
    member: undefined,
    actor,
  }) as Parameters<typeof participantName>[0];

it("names connected participants with their workspace", () => {
  expect(
    participantName(external({ displayName: "Fabia", externalWorkspaceName: "Sandbox" })),
  ).toBe(m.connect_calls_person_workspace({ name: "Fabia", workspace: "Sandbox" }));
  expect(participantName(external({ displayName: "Fabia", externalWorkspaceName: null }))).toBe(
    "Fabia",
  );
});

it("keeps guests on their own name or the guest fallback", () => {
  expect(
    participantName({ id: "participant-sam", kind: "guest", guestName: "Sam", member: undefined }),
  ).toBe("Sam");
  expect(
    participantName({ id: "participant-guest", kind: "guest", guestName: null, member: undefined }),
  ).toBe(m.calls_recap_guest_fallback_name());
});

it("names a voice by its person, or by its number on the device", () => {
  const voice = {
    id: "voice-9",
    kind: "voice",
    guestName: null,
    member: undefined,
    voiceIndex: 9,
  } as const;

  expect(participantName(voice, new Map([["voice-9", 2]]))).toBe(
    m.calls_room_voice_label({ number: 2 }),
  );
  expect(participantName({ ...voice, person: { name: "Priya Raman" } })).toBe("Priya Raman");
});

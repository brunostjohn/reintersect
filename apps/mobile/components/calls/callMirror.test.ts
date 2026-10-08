/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ConnectCallMirrorPerson } from "@reintersect/database/browser";
import { m } from "@reintersect/copy/messages";
import {
  mirrorFacts,
  mirrorPeople,
  mirrorPersonName,
  mirrorRsvpGroups,
  toMirrorCallPerson,
} from "./callMirror";

const person = (patch: Partial<ConnectCallMirrorPerson>): ConnectCallMirrorPerson => ({
  key: "p-1",
  identity: null,
  kind: "external",
  actorId: null,
  name: "Fabia Becaus",
  workspaceName: "Sandbox",
  avatarUrl: null,
  present: false,
  joined: false,
  invited: false,
  rsvp: null,
  handle: null,
  ...patch,
});

it("decodes mirror people and drops payloads that do not match", () => {
  expect(mirrorPeople({ people: [person({})] })).toHaveLength(1);
  expect(mirrorPeople({ people: [{ key: "broken" }] })).toEqual([]);
  expect(mirrorPeople({ people: null })).toEqual([]);
});

it("qualifies external people with their workspace and keeps local people plain", () => {
  expect(mirrorPersonName(person({}))).toBe(
    m.connect_calls_person_workspace({ name: "Fabia Becaus", workspace: "Sandbox" }),
  );
  expect(mirrorPersonName(person({ kind: "local", workspaceName: null, name: "Bruno" }))).toBe(
    "Bruno",
  );
  expect(mirrorPersonName(person({ kind: "guest", name: " " }))).toBe(
    m.calls_recap_guest_fallback_name(),
  );
});

it("maps local people to their member avatar and others to initials", () => {
  expect(toMirrorCallPerson(person({ kind: "local", actorId: "member-1" }))).toMatchObject({
    memberId: "member-1",
    kind: "member",
  });
  expect(toMirrorCallPerson(person({ actorId: "actor-1" }))).toMatchObject({
    memberId: null,
    kind: "external",
  });
});

it("counts joined people in the ended facts", () => {
  const people = [person({ joined: true }), person({ key: "p-2", joined: false })];

  expect(mirrorFacts({ durationSeconds: 2040, people })).toContain(
    m.calls_format_people({ count: 1 }),
  );
});

it("groups invited people by answer in the web's order", () => {
  const groups = mirrorRsvpGroups([
    person({ key: "a", invited: true, rsvp: null }),
    person({ key: "b", invited: true, rsvp: "going" }),
    person({ key: "c", invited: false, rsvp: "going" }),
  ]);

  expect(groups.map(({ key, people }) => [key, people.length])).toEqual([
    ["going", 1],
    ["pending", 1],
  ]);
});

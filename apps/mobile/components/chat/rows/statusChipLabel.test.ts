/// <reference types="jest" />

import type { ChatAuthor, StatusChip } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { showsLine, showsStatus, statusChipLabel } from "./statusChipLabel";

const person = (shortName: string, isViewer = false): ChatAuthor => ({
  actorId: `member-${shortName}`,
  name: shortName,
  shortName,
  identity: {
    kind: "member",
    id: `member-${shortName}`,
    name: shortName,
    subtitle: null,
    avatarId: `member-${shortName}`,
    user: null,
    href: "/people",
  },
  isViewer,
});

const chip = (overrides: Partial<StatusChip> = {}): StatusChip => ({
  phase: "waiting",
  engaged: true,
  circleStatusId: null,
  label: null,
  icon: null,
  waitingOn: [],
  waitingOnRoom: false,
  setBy: { kind: "machine", cause: null },
  why: null,
  changedAt: 0,
  ...overrides,
});

describe("showsLine", () => {
  it("shows a line only when it is worth showing and the conversation is engaged", () => {
    expect(showsLine({ lineShown: true, engaged: true })).toBe(true);
    expect(showsLine({ lineShown: false, engaged: true })).toBe(false);
    expect(showsLine({ lineShown: true, engaged: false })).toBe(false);
    expect(showsLine({ lineShown: false, engaged: false })).toBe(false);
  });
});

describe("showsStatus", () => {
  it("hides Discussing until the conversation is engaged", () => {
    expect(showsStatus(chip({ phase: "discussing", engaged: false }))).toBe(false);
    expect(showsStatus(chip({ phase: "discussing", engaged: true }))).toBe(true);
  });

  it("shows every other phase whether or not the conversation is engaged", () => {
    const others: ReadonlyArray<StatusChip["phase"]> = [
      "waiting",
      "agreed",
      "decided",
      "doing",
      "done",
      "quiet",
    ];

    expect(others.map((phase) => showsStatus(chip({ phase, engaged: false })))).toStrictEqual(
      others.map(() => true),
    );
    expect(others.map((phase) => showsStatus(chip({ phase, engaged: true })))).toStrictEqual(
      others.map(() => true),
    );
  });
});

describe("statusChipLabel", () => {
  it("uses a circle status's own label", () => {
    expect(statusChipLabel(chip({ label: "In review" }))).toBe("In review");
  });

  it("names the phase outside waiting", () => {
    expect(statusChipLabel(chip({ phase: "agreed" }))).toBe(
      m.circle_chat_status_phase({ phase: "agreed" }),
    );
  });

  it.each([
    { name: "you", waitingOn: [person("Theo", true)], text: m.circle_chat_status_waiting_on_you() },
    {
      name: "you and others",
      waitingOn: [person("Kai"), person("Theo", true)],
      text: m.circle_chat_status_waiting_on_you_group({ count: 1 }),
    },
    {
      name: "one person",
      waitingOn: [person("Kai")],
      text: m.circle_chat_status_waiting_on({ name: "Kai" }),
    },
    {
      name: "a group",
      waitingOn: [person("Kai"), person("Ada"), person("Mira")],
      text: m.circle_chat_status_waiting_on_group({ name: "Kai", count: 2 }),
    },
  ])("says who it's waiting on: $name", ({ waitingOn, text }) => {
    expect(statusChipLabel(chip({ waitingOn }))).toBe(text);
  });

  it("waits for an answer from the room", () => {
    expect(statusChipLabel(chip({ waitingOnRoom: true }))).toBe(
      m.circle_chat_status_waiting_for_answer(),
    );
    expect(statusChipLabel(chip())).toBe(m.circle_chat_status_phase({ phase: "waiting" }));
  });
});

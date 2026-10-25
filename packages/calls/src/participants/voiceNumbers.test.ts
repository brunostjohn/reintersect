import { describe, expect, it } from "@effect/vitest";
import { voiceDisplayNumbers } from "./voiceNumbers";

const voice = (id: string, deviceParticipantId: string, voiceIndex: number) => ({
  id,
  deviceParticipantId,
  voiceIndex,
});

describe("voiceDisplayNumbers", () => {
  it("numbers each device's voices from one in voice index order", () => {
    const numbers = voiceDisplayNumbers([
      voice("room-b", "room", 9),
      voice("room-a", "room", 1),
      voice("laptop-a", "laptop", 0),
      voice("room-c", "room", 17),
    ]);

    expect(Object.fromEntries(numbers)).toStrictEqual({
      "room-a": 1,
      "room-b": 2,
      "room-c": 3,
      "laptop-a": 1,
    });
  });

  it("skips rows that are not voices", () => {
    const numbers = voiceDisplayNumbers([
      { id: "bruno", deviceParticipantId: null, voiceIndex: null },
      { id: "broken", deviceParticipantId: "room", voiceIndex: null },
      voice("room-a", "room", 8),
    ]);

    expect(Object.fromEntries(numbers)).toStrictEqual({ "room-a": 1 });
  });
});

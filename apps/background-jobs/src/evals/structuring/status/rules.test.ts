import { CORPUS } from "@reintersect/chat-structuring/corpus";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { rulesStatusAt, statusEvidenceAt } from "#evals/structuring/status/rules";

const scriptOf = (id: string) =>
  Option.getOrThrow(Array.findFirst(CORPUS, (candidate) => candidate.id === id));

const script = scriptOf("waiting-on-kai");

const ROOM_QUESTIONS = scriptOf("room-questions");

const statusAt = (conversation: string, atMs: number, inScript = script) => {
  const { phase, waitingOn } = Option.getOrThrow(
    rulesStatusAt({ script: inScript, conversation, atMs }),
  );

  return { phase, waitingOn };
};

describe("rules status over a corpus script", () => {
  it("waits on Kai after a direct question and clears when he replies", () => {
    expect(statusAt("rate-limits", 320_000)).toEqual({ phase: "waiting", waitingOn: ["kai"] });
    expect(statusAt("rate-limits", 13_210_000)).toEqual({ phase: "discussing", waitingOn: [] });
  });

  it("waits for an answer from the room until Theo replies to Juno's question", () => {
    expect(statusAt("pg-pool", 965_000)).toEqual({ phase: "waiting", waitingOn: [] });
    expect(statusAt("pg-pool", 1_060_000)).toEqual({ phase: "discussing", waitingOn: [] });
  });

  it("waits on Kai once Theo pings him right after asking the room, until Kai replies", () => {
    expect(statusAt("e2e-flake", 140_000, ROOM_QUESTIONS)).toEqual({
      phase: "waiting",
      waitingOn: [],
    });
    expect(statusAt("e2e-flake", 170_000, ROOM_QUESTIONS)).toEqual({
      phase: "waiting",
      waitingOn: ["kai"],
    });
    expect(statusAt("e2e-flake", 250_000, ROOM_QUESTIONS)).toEqual({
      phase: "waiting",
      waitingOn: ["kai"],
    });
    expect(statusAt("e2e-flake", 570_000, ROOM_QUESTIONS)).toEqual({
      phase: "discussing",
      waitingOn: [],
    });
  });

  it("clears a room question on a reaction or an answer, and ignores anyone that asks nothing", () => {
    const settings = (atMs: number) => statusAt("settings-page", atMs, ROOM_QUESTIONS).phase;

    expect(settings(900_000)).toBe("discussing");
    expect(settings(1_200_000)).toBe("waiting");
    expect(settings(1_260_000)).toBe("discussing");
    expect(settings(1_800_000)).toBe("discussing");
    expect(settings(2_400_000)).toBe("waiting");
    expect(settings(2_480_000)).toBe("discussing");
  });

  it("doesn't wait on Kai when Theo's answer asks him something back", () => {
    expect(statusAt("invite-spam", 49_400, scriptOf("launch-week-tangle"))).toEqual({
      phase: "discussing",
      waitingOn: [],
    });
  });

  it("doesn't wait for an answer on a question that puts a choice to the group", () => {
    expect(statusAt("queue-choice", 20_000, scriptOf("reopened-decision"))).toEqual({
      phase: "discussing",
      waitingOn: [],
    });
    expect(statusAt("search-reindex", 97_512_000, scriptOf("stuck-agreed"))).toEqual({
      phase: "discussing",
      waitingOn: [],
    });
  });

  it("follows linked work into doing and done", () => {
    expect(statusAt("deploy-queue", 2_410_000).phase).toBe("doing");
    expect(statusAt("deploy-queue", 3_020_000).phase).toBe("done");
  });

  it("marks an agreed proposal", () => {
    expect(statusAt("webhook-timeouts", 5_925_000).phase).toBe("agreed");
  });

  it("records the agreement it reaches on the proposal the rules backed", () => {
    expect(
      Option.map(
        rulesStatusAt({ script, conversation: "webhook-timeouts", atMs: 5_925_000 }),
        ({ agreedMessageId }) => agreedMessageId,
      ),
    ).toEqual(Option.some("w055"));
  });

  it("emits evidence only for the conversation, and no inference of its own", () => {
    const evidence = statusEvidenceAt({
      script,
      conversation: "deploy-queue",
      atMs: 3_020_000,
    });

    expect(Array.some(evidence, ({ _tag }) => _tag === "Inference")).toBe(false);
    expect(
      Array.map(
        Array.filter(evidence, ({ _tag }) => _tag === "Work"),
        ({ _tag }) => _tag,
      ),
    ).toEqual(["Work", "Work"]);
  });
});

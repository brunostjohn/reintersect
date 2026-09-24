import type { MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { listAnswerStyle } from "./answerStyle";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const FABIA: MemorySubject = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const testLayer = createAllDbsLayer({ seed: true });

interface SeedMemoryOptions {
  readonly createdAt: Date;
  readonly forgotten?: boolean;
  readonly id: string;
  readonly memberId?: string;
  readonly superseded?: boolean;
  readonly tag?: string | null;
  readonly text: string;
}

const seedMemory = Effect.fn("answerStyle.test.seedMemory")(function* ({
  createdAt,
  forgotten = false,
  id,
  memberId = BRUNO_MEMBER_ID,
  superseded = false,
  tag = "answer_style",
  text,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "member",
      scopeKey: `member:${memberId}`,
      memberId,
      kind: "preference",
      text,
      salience: "core",
      contentHash: id,
      tag,
      createdAt,
      forgottenAt: forgotten ? new Date("2026-09-14T00:00:00.000Z") : null,
      supersededAt: superseded ? new Date("2026-09-14T00:00:00.000Z") : null,
      extractionVersion: "test",
    },
    select: { id: true },
  });
});

const day = (date: string) => new Date(`${date}T09:00:00.000Z`);

const NEWEST_ID = "mem0answerstylenewest001";
const OLDEST_ID = "mem0answerstyleoldest001";
const UNTAGGED_ID = "mem0answerstyleplain0001";
const SUPERSEDED_ID = "mem0answerstylesuperse01";
const FORGOTTEN_ID = "mem0answerstyleforgott01";
const OTHER_MEMBER_ID = "mem0answerstyleotherme01";

const seedRules = Effect.all(
  [
    seedMemory({
      id: OLDEST_ID,
      text: "Bruno St John wants the command shown before the explanation.",
      createdAt: day("2026-09-01"),
    }),
    seedMemory({
      id: NEWEST_ID,
      text: "Bruno St John wants answers written in British spelling.",
      createdAt: day("2026-09-10"),
    }),
    seedMemory({
      id: UNTAGGED_ID,
      text: "Bruno St John keeps pull requests under 750 lines of source.",
      createdAt: day("2026-09-11"),
      tag: null,
    }),
    seedMemory({
      id: SUPERSEDED_ID,
      text: "Bruno St John wants answers kept to three sentences.",
      createdAt: day("2026-09-12"),
      superseded: true,
    }),
    seedMemory({
      id: FORGOTTEN_ID,
      text: "Bruno St John wants every answer to open with a summary.",
      createdAt: day("2026-09-13"),
      forgotten: true,
    }),
    seedMemory({
      id: OTHER_MEMBER_ID,
      memberId: FABIA_MEMBER_ID,
      text: "Fabia Costa wants answers to skip the preamble.",
      createdAt: day("2026-09-13"),
    }),
  ],
  { concurrency: 1 },
);

describe("listAnswerStyle", () => {
  it.effect(
    "returns the current tagged rules of the subject alone, newest first",
    () =>
      Effect.gen(function* () {
        yield* seedRules;

        const rules = yield* listAnswerStyle({ subject: BRUNO });
        const fabia = yield* listAnswerStyle({ subject: FABIA });

        expect(Array.map(rules, ({ id }) => id)).toStrictEqual([NEWEST_ID, OLDEST_ID]);
        expect(rules[0]?.text).toBe("Bruno St John wants answers written in British spelling.");
        expect(Array.map(fabia, ({ id }) => id)).toStrictEqual([OTHER_MEMBER_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

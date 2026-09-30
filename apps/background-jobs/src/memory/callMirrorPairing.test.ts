import type { MemoryRelationWrite, MemoryTag, MemoryWrite } from "@reintersect/agent-memory";
import type { PreviousMirrorRow } from "#memory/callMirrorPairing";
import { describe, expect, it } from "@effect/vitest";
import { HashMap } from "effect";
import { pairWithPrevious } from "#memory/callMirrorPairing";

const CALL_ORIGIN_AT = new Date("2026-10-06T14:00:00.000Z");

const priceRelation = (subject: string, object: string): MemoryRelationWrite => ({
  subjectName: subject,
  subjectNormalized: subject.toLowerCase(),
  relation: "stated",
  objectName: object,
  objectNormalized: object.toLowerCase(),
});

interface WriteOptions {
  readonly kind?: MemoryWrite["kind"];
  readonly relations?: ReadonlyArray<MemoryRelationWrite>;
  readonly tag?: MemoryTag | null;
  readonly text: string;
}

const write = ({
  kind = "knowledge",
  relations = [],
  tag = null,
  text,
}: WriteOptions): MemoryWrite => ({
  scope: { kind: "circle", organizationId: "org_1", teamId: "team_1" },
  kind,
  text,
  salience: "useful",
  aboutMemberId: null,
  validUntil: null,
  dueAt: null,
  tag,
  provenance: [],
  entities: [],
  relations,
  extractionVersion: null,
  recordedAt: CALL_ORIGIN_AT,
});

const previous = (
  row: Partial<PreviousMirrorRow> & Pick<PreviousMirrorRow, "id" | "text">,
): PreviousMirrorRow => ({
  aboutMemberId: null,
  keptAt: null,
  kind: "knowledge",
  relations: [],
  tag: null,
  ...row,
});

const PRICE_KEY = "acme|stated|price per seat";

describe("pairWithPrevious", () => {
  it("pairs a figure with the same label however much its value moved", () => {
    const newPrice = write({
      relations: [priceRelation("Acme", "Price per seat")],
      tag: "counterpart_fact",
      text: "Acme said price per seat is $22 per month",
    });
    const paired = pairWithPrevious({
      callOriginAt: CALL_ORIGIN_AT,
      previous: [
        previous({
          id: "mem_seats",
          relations: [priceRelation("Acme", "Seats")],
          tag: "counterpart_fact",
          text: "Acme said seats is 50",
        }),
        previous({
          id: "mem_price",
          relations: [priceRelation("Acme", "Price per seat")],
          tag: "counterpart_fact",
          text: "Acme said price per seat is $18 per month",
        }),
      ],
      priors: HashMap.empty(),
      writes: [newPrice],
    });

    expect(paired.operations).toStrictEqual([
      { operation: "supersede", supersedesId: "mem_price", memory: newPrice },
    ]);
    expect(paired.unpairedIds).toStrictEqual(["mem_seats"]);
  });

  it("never pairs rows with different tags, even with the same words", () => {
    const told = write({ tag: "told_counterpart", text: "We told Acme churn is 3% monthly" });
    const paired = pairWithPrevious({
      callOriginAt: CALL_ORIGIN_AT,
      previous: [previous({ id: "mem_ours", text: "We told Acme churn is 3% monthly" })],
      priors: HashMap.empty(),
      writes: [told],
    });

    expect(paired.operations).toStrictEqual([{ operation: "add", memory: told }]);
    expect(paired.unpairedIds).toStrictEqual(["mem_ours"]);
  });

  it("leaves a kept promise untouched instead of rewriting or retracting it", () => {
    const promise = write({
      kind: "commitment",
      tag: "counterpart_promise",
      text: "Ana (Acme) will send the staging credentials",
    });
    const paired = pairWithPrevious({
      callOriginAt: CALL_ORIGIN_AT,
      previous: [
        previous({
          id: "mem_kept",
          keptAt: new Date("2026-10-01T09:00:00.000Z"),
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Ana (Acme) will send the staging credentials",
        }),
        previous({
          id: "mem_kept_dropped",
          keptAt: new Date("2026-10-01T09:00:00.000Z"),
          kind: "commitment",
          tag: "counterpart_promise",
          text: "Ana (Acme) will book the security review",
        }),
      ],
      priors: HashMap.empty(),
      writes: [promise],
    });

    expect(paired.operations).toStrictEqual([]);
    expect(paired.unpairedIds).toStrictEqual([]);
  });

  it("chains a figure onto an older call's and never over a newer call's", () => {
    const newPrice = write({
      relations: [priceRelation("Acme", "Price per seat")],
      tag: "counterpart_fact",
      text: "Acme said price per seat is $22 per month",
    });
    const older = pairWithPrevious({
      callOriginAt: CALL_ORIGIN_AT,
      previous: [],
      priors: HashMap.make([
        PRICE_KEY,
        { id: "mem_older", observedAt: new Date("2026-09-22T14:00:13.000Z") },
      ]),
      writes: [newPrice],
    });
    const newer = pairWithPrevious({
      callOriginAt: CALL_ORIGIN_AT,
      previous: [],
      priors: HashMap.make([
        PRICE_KEY,
        { id: "mem_newer", observedAt: new Date("2026-10-13T14:00:13.000Z") },
      ]),
      writes: [newPrice],
    });

    expect(older.operations).toStrictEqual([
      { operation: "supersede", supersedesId: "mem_older", memory: newPrice },
    ]);
    expect(newer.operations).toStrictEqual([]);
  });
});

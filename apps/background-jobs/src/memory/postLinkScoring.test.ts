import { describe, expect, it } from "@effect/vitest";
import {
  ENTITY_DOCUMENT_FREQUENCY_FLOOR,
  entityDocumentFrequencyCap,
  entityOverlapScore,
  MEMORY_LINK_LIMIT,
  scoreMemoryLinks,
} from "#memory/postLinkScoring";

const ENTITIES = ["klipy", "billing", "invoices", "replica lag", "digest window"];

const overlap = (postId: string, shared: number, entityCount: number) => ({
  entityCount,
  postId,
  sharedEntities: ENTITIES.slice(0, shared),
});

describe("entityDocumentFrequencyCap", () => {
  it("keeps a floor so a young workspace still has distinctive entities", () => {
    expect(entityDocumentFrequencyCap(0)).toBe(ENTITY_DOCUMENT_FREQUENCY_FLOOR);
    expect(entityDocumentFrequencyCap(6)).toBe(ENTITY_DOCUMENT_FREQUENCY_FLOOR);
    expect(entityDocumentFrequencyCap(6)).toBeGreaterThanOrEqual(3);
  });

  it("scales with the workspace so background entities drop out", () => {
    expect(entityDocumentFrequencyCap(100)).toBe(25);
    expect(entityDocumentFrequencyCap(41)).toBe(11);
  });
});

describe("entityOverlapScore", () => {
  it("is the Jaccard overlap of the two entity sets", () => {
    expect(entityOverlapScore(3, 10, 12)).toBeCloseTo(3 / 19);
    expect(entityOverlapScore(0, 0, 0)).toBe(0);
  });
});

describe("scoreMemoryLinks", () => {
  it("rejects an entity overlap below the shared entity floor", () => {
    expect(
      scoreMemoryLinks({
        entityOverlaps: [overlap("post-two-entities", 2, 4)],
        sharedMemories: [],
        sourceEntityCount: 4,
      }),
    ).toStrictEqual([]);
  });

  it("rejects three shared entities when the sets barely overlap", () => {
    expect(
      scoreMemoryLinks({
        entityOverlaps: [overlap("post-wide", 3, 40)],
        sharedMemories: [],
        sourceEntityCount: 40,
      }),
    ).toStrictEqual([]);
  });

  it("keeps three shared entities when the sets genuinely overlap", () => {
    const [link] = scoreMemoryLinks({
      entityOverlaps: [overlap("post-focused", 3, 12)],
      sharedMemories: [],
      sourceEntityCount: 10,
    });

    expect(link).toMatchObject({
      postId: "post-focused",
      reason: "Also mentions klipy, billing and invoices",
    });
    expect(link?.score).toBeCloseTo((3 / 19) * 0.5);
  });

  it("ranks shared memories above every entity overlap and names the count", () => {
    const links = scoreMemoryLinks({
      entityOverlaps: [overlap("post-focused", 5, 6)],
      sharedMemories: [{ count: 1, postId: "post-one-memory" }],
      sourceEntityCount: 6,
    });

    expect(links.map(({ postId }) => postId)).toStrictEqual(["post-one-memory", "post-focused"]);
    expect(links[0]).toMatchObject({ reason: "Shares 1 memory", score: 0.6 });
    expect(
      scoreMemoryLinks({
        entityOverlaps: [],
        sharedMemories: [{ count: 3, postId: "post-three" }],
        sourceEntityCount: 0,
      })[0],
    ).toMatchObject({ reason: "Shares 3 memories", score: 0.8 });
  });

  it("drops an entity overlap that a shared memory already covers and caps the list", () => {
    const links = scoreMemoryLinks({
      entityOverlaps: [overlap("post-one-memory", 5, 5), overlap("post-focused", 4, 5)],
      sharedMemories: Array.from({ length: MEMORY_LINK_LIMIT }, (_, index) => ({
        count: index + 1,
        postId: index === 0 ? "post-one-memory" : `post-memory-${index}`,
      })),
      sourceEntityCount: 5,
    });

    expect(links).toHaveLength(MEMORY_LINK_LIMIT);
    expect(links.filter(({ postId }) => postId === "post-one-memory")).toHaveLength(1);
    expect(links.map(({ postId }) => postId)).not.toContain("post-focused");
  });
});

import { describe, expect, it } from "vitest";
import {
  entityCharacterFold,
  MAX_ENTITIES_PER_MEMORY,
  MAX_RELATIONS_PER_MEMORY,
  MEMORY_ENTITY_NAME_MAX_CHARS,
  MEMORY_RELATION_NAME_MAX_CHARS,
  normalizeEntityName,
  normalizeRelationName,
} from "./entity";

const NON_LATIN_NAMES = ["田中太郎", "Пётр Иванов", "Ελένη", "מרים", "شركة"];

describe("memory entity limits", () => {
  it("caps entities and relations per memory", () => {
    expect(MAX_ENTITIES_PER_MEMORY).toBe(6);
    expect(MAX_RELATIONS_PER_MEMORY).toBe(3);
  });
});

describe("normalizeEntityName", () => {
  it("strips diacritics through NFKD and lowercases", () => {
    expect(normalizeEntityName("Zoë Müller")).toBe("zoe muller");
    expect(normalizeEntityName("Café Alfama")).toBe("cafe alfama");
  });

  it("strips surrounding quotes", () => {
    expect(normalizeEntityName('"Zero replica"')).toBe("zero replica");
    expect(normalizeEntityName("“Thai Orchid”")).toBe("thai orchid");
  });

  it("strips a trailing possessive", () => {
    expect(normalizeEntityName("Bruno's")).toBe("bruno");
    expect(normalizeEntityName("Reintersect’s")).toBe("reintersect");
  });

  it("collapses whitespace", () => {
    expect(normalizeEntityName("  Thai   Orchid\n")).toBe("thai orchid");
  });

  it("keeps the identifier characters a path, file or command needs", () => {
    expect(normalizeEntityName("reintersect/rei-agent_memory.ts")).toBe(
      "reintersect/rei-agent_memory.ts",
    );
  });

  it("drops punctuation that names nothing", () => {
    expect(normalizeEntityName("Devin Park, Jr.")).toBe("devin park jr.");
    expect(normalizeEntityName("Zero (the sync engine)")).toBe("zero the sync engine");
  });

  it("caps the normalised name at the wire length", () => {
    const normalized = normalizeEntityName("a".repeat(MEMORY_ENTITY_NAME_MAX_CHARS + 40));

    expect(normalized).toHaveLength(MEMORY_ENTITY_NAME_MAX_CHARS);
  });

  it("is idempotent, so both sides of retrieval agree", () => {
    const names = ['"Zoë Müller\'s"', "Reintersect/Dashboard", "  the   deploy  "];

    for (const name of names) {
      expect(normalizeEntityName(normalizeEntityName(name))).toBe(normalizeEntityName(name));
    }
  });

  it("keeps a name written in a script Latin letters cannot spell", () => {
    expect(NON_LATIN_NAMES.map(normalizeEntityName)).toStrictEqual([
      "田中太郎",
      "петр иванов",
      "ελενη",
      "מרים",
      "شركة",
    ]);

    for (const name of NON_LATIN_NAMES) {
      expect(normalizeEntityName(normalizeEntityName(name))).toBe(normalizeEntityName(name));
    }
  });
});

describe("entityCharacterFold", () => {
  it("agrees with normalizeEntityName on every punctuation character a name keeps", () => {
    const name = "Reintersect/Rei-Agent_Memory.ts and Meilisearch";

    expect(entityCharacterFold(name)).toBe(normalizeEntityName(name));
  });

  it("folds a haystack the same way it folds a name", () => {
    const haystack = entityCharacterFold("Пётр Иванов reviews the Meilisearch rebuild.");

    expect(haystack).toContain(normalizeEntityName("Пётр Иванов"));
    expect(haystack).toContain(normalizeEntityName("Meilisearch"));
  });
});

describe("normalizeRelationName", () => {
  it("writes a snake_case verb phrase", () => {
    expect(normalizeRelationName("Works On")).toBe("works_on");
    expect(normalizeRelationName("reports-to")).toBe("reports_to");
  });

  it("keeps only letters, digits and underscores", () => {
    expect(normalizeRelationName("deployed with!")).toBe("deployed_with");
    expect(normalizeRelationName("déployé avec")).toBe("deploye_avec");
  });

  it("keeps a relation written in a script Latin letters cannot spell", () => {
    expect(normalizeRelationName("работает в")).toBe("работает_в");
  });

  it("trims surrounding and repeated underscores", () => {
    expect(normalizeRelationName("  __owns__  ")).toBe("owns");
  });

  it("keeps a name of one, two or three words", () => {
    expect(normalizeRelationName("owns")).toBe("owns");
    expect(normalizeRelationName("works on")).toBe("works_on");
    expect(normalizeRelationName("is on call for")).toBe("");
    expect(normalizeRelationName("is recovering from")).toBe("is_recovering_from");
  });

  it("yields nothing for a sentence dressed up as a relation", () => {
    expect(normalizeRelationName("is_recovering_from_surgery")).toBe("");
    expect(normalizeRelationName(`${"depends ".repeat(12)}on`)).toBe("");
  });

  it("caps the relation at the wire length without a trailing underscore", () => {
    const normalized = normalizeRelationName(`${"a".repeat(60)} b`);

    expect(normalized.length).toBeLessThanOrEqual(MEMORY_RELATION_NAME_MAX_CHARS);
    expect(normalized.endsWith("_")).toBe(false);
  });

  it("is idempotent", () => {
    const relations = ["Works On", "  __owns__  ", "reports-to", "is_recovering_from_surgery"];

    for (const relation of relations) {
      expect(normalizeRelationName(normalizeRelationName(relation))).toBe(
        normalizeRelationName(relation),
      );
    }
  });
});

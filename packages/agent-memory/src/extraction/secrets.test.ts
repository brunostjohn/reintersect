import { describe, expect, it } from "vitest";
import {
  containsMemorySecretShape,
  containsSecretShape,
  SECRET_PATTERNS,
  scrubSecretShapes,
  secretScanFields,
} from "./secrets";

const OMITTED = "[value omitted]";

const CLEAN_TARGET = {
  text: "Devin Park owns Meilisearch indexing at Reintersect.",
  entities: [{ name: "Devin Park" }, { name: "Meilisearch" }],
  relations: [{ subjectName: "Devin Park", relation: "owns", objectName: "Meilisearch" }],
};

const cases = [
  {
    name: "environmentAssignment",
    text: "Set MEILI_MASTER_KEY=hunter2hunter2 first.",
    expected: `Set MEILI_MASTER_KEY=${OMITTED} first.`,
  },
  {
    name: "githubToken",
    text: "Use ghp_abcdefghijklmnopqrstuvwxyz0123 for the push.",
    expected: `Use ${OMITTED} for the push.`,
  },
  {
    name: "githubPersonalAccessToken",
    text: "Use github_pat_11ABCDEFG0aBcDeFgHiJkLmNoPqRsTuVwXyZ for the push.",
    expected: `Use ${OMITTED} for the push.`,
  },
  {
    name: "openAiKey",
    text: "The key sk-proj-abcdefghijklmnopqrst expired.",
    expected: `The key ${OMITTED} expired.`,
  },
  {
    name: "slackToken",
    text: "Bot token xoxb-123456789012-abcdefghijkl rotated.",
    expected: `Bot token ${OMITTED} rotated.`,
  },
  {
    name: "awsAccessKeyId",
    text: "Key AKIAIOSFODNN7EXAMPLE belongs to the staging user.",
    expected: `Key ${OMITTED} belongs to the staging user.`,
  },
  {
    name: "jsonWebToken",
    text: "Session eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r expired.",
    expected: `Session ${OMITTED} expired.`,
  },
  {
    name: "connectionUrl",
    text: "Point it at postgres://app:hunter2@db.internal:5432/reintersect today.",
    expected: `Point it at postgres://${OMITTED}@db.internal:5432/reintersect today.`,
  },
  {
    name: "bearerToken",
    text: "Send Authorization: Bearer abcdefghijklmnop with the request.",
    expected: `Send Authorization: Bearer ${OMITTED} with the request.`,
  },
  {
    name: "longHexRun",
    text: `The blob ${"a1b2c3d4".repeat(5)} showed up in the log.`,
    expected: `The blob ${OMITTED} showed up in the log.`,
  },
];

describe("scrubSecretShapes", () => {
  it.each(cases)("redacts a $name", ({ text, expected }) => {
    expect(scrubSecretShapes(text)).toBe(expected);
  });

  it("covers every declared pattern", () => {
    expect(SECRET_PATTERNS.map((pattern) => pattern.name).sort()).toStrictEqual(
      cases.map((entry) => entry.name).sort(),
    );
  });

  it("keeps the environment variable name", () => {
    expect(
      scrubSecretShapes("Set GH_PACKAGES_TOKEN=ghp_realtokenvalue00000000 before deploying."),
    ).toBe(`Set GH_PACKAGES_TOKEN=${OMITTED} before deploying.`);
  });

  it("keeps a git commit sha", () => {
    const sha = "a".repeat(39).concat("f");

    expect(scrubSecretShapes(`The fix landed in commit ${sha} on dev.`)).toBe(
      `The fix landed in commit ${sha} on dev.`,
    );
    expect(scrubSecretShapes(`The fix landed in ${sha} (sha) on dev.`)).toBe(
      `The fix landed in ${sha} (sha) on dev.`,
    );
  });

  it("leaves ordinary memory text alone", () => {
    const text = "Reintersect keeps PRs under 750 lines of source and splits them otherwise.";

    expect(scrubSecretShapes(text)).toBe(text);
  });
});

describe("containsSecretShape", () => {
  it.each(cases)("detects a $name", ({ text }) => {
    expect(containsSecretShape(text)).toBe(true);
  });

  it("accepts a memory that only names the variable", () => {
    expect(
      containsSecretShape("The dev stack needs DOCKER_HOST pointing at the Colima socket."),
    ).toBe(false);
  });

  it("accepts an environment assignment whose name is not secret-shaped", () => {
    expect(containsSecretShape("Run with DOCKER_HOST=unix:///var/run/colima.sock first.")).toBe(
      false,
    );
    expect(
      containsSecretShape("CI sets PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64 first."),
    ).toBe(false);
  });

  it("accepts a memory quoting a commit sha", () => {
    expect(containsSecretShape(`The revert is commit ${"f".repeat(40)} on dev.`)).toBe(false);
  });
});

describe("containsMemorySecretShape", () => {
  it("scans the text, every entity name and every relation name", () => {
    expect(secretScanFields(CLEAN_TARGET)).toStrictEqual([
      "Devin Park owns Meilisearch indexing at Reintersect.",
      "Devin Park",
      "Meilisearch",
      "Devin Park",
      "owns",
      "Meilisearch",
    ]);
  });

  it("accepts a memory whose text, entities and relations name nothing secret", () => {
    expect(containsMemorySecretShape(CLEAN_TARGET)).toBe(false);
  });

  it("rejects a secret smuggled into an entity name", () => {
    expect(
      containsMemorySecretShape({
        ...CLEAN_TARGET,
        entities: [{ name: "ghp_abcdefghijklmnopqrstuvwxyz0123" }],
      }),
    ).toBe(true);
  });

  it("rejects a secret smuggled into a relation subject, name or object", () => {
    const secret = "AKIAIOSFODNN7EXAMPLE";

    expect(
      containsMemorySecretShape({
        ...CLEAN_TARGET,
        relations: [{ subjectName: secret, relation: "owns", objectName: "Meilisearch" }],
      }),
    ).toBe(true);
    expect(
      containsMemorySecretShape({
        ...CLEAN_TARGET,
        relations: [{ subjectName: "Devin Park", relation: secret, objectName: "Meilisearch" }],
      }),
    ).toBe(true);
    expect(
      containsMemorySecretShape({
        ...CLEAN_TARGET,
        relations: [{ subjectName: "Devin Park", relation: "owns", objectName: secret }],
      }),
    ).toBe(true);
  });

  it("rejects a secret in the text even when the names are clean", () => {
    expect(
      containsMemorySecretShape({
        ...CLEAN_TARGET,
        text: "Meilisearch runs with MEILI_MASTER_KEY=hunter2hunter2 on the stack.",
      }),
    ).toBe(true);
  });
});

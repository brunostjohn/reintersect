import { FileSystem, Path } from "@effect/platform";
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Record } from "effect";
import {
  CONTRACT_JSON_SCHEMAS,
  CONTRACT_SCHEMA_PATH,
  renderContractSchemas,
} from "./jsonSchema.ts";
import { STRUCTURING_CONTRACT_VERSION, StructuringTaskSchema } from "./tasks.ts";

describe("contract JSON Schemas", () => {
  it("covers every task and the shared shapes", () => {
    expect(Record.keys(CONTRACT_JSON_SCHEMAS.tasks).sort()).toEqual(
      [...StructuringTaskSchema.literals].sort(),
    );
    expect(Record.keys(CONTRACT_JSON_SCHEMAS.shapes)).toEqual([
      "ChatMessage",
      "ConversationCard",
      "CandidateCard",
      "StatusSet",
    ]);
    expect(JSON.parse(renderContractSchemas()).version).toBe(STRUCTURING_CONTRACT_VERSION);
  });

  it.effect("matches the committed schemas file (run `contract:schema` after a change)", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const root = yield* path.fromFileUrl(new URL("../..", import.meta.url));
      const committed = yield* fs.readFileString(path.join(root, CONTRACT_SCHEMA_PATH));

      expect(JSON.parse(committed)).toEqual(JSON.parse(renderContractSchemas()));
    }).pipe(Effect.provide(Layer.merge(NodeFileSystem.layer, NodePath.layer))),
  );
});

import { FileSystem, Path } from "@effect/platform";
import { DateTime, Effect } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { DocumentsArtifactSchema, DocumentsRunArtifactSchema } from "#evals/documents/types";

export const writeDocumentsJson = Effect.fn("evals.documents.writeJson")(function* (
  destination: string,
  value: unknown,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const temporary = `${destination}.partial`;

  yield* fileSystem.makeDirectory(path.dirname(destination), { recursive: true });
  yield* fileSystem.writeFileString(temporary, `${JSON.stringify(value, null, 2)}\n`);
  yield* fileSystem.rename(temporary, destination);
});

export const documentsArtifactTimestamp = DateTime.now.pipe(Effect.map(DateTime.formatIso));

export const readDocumentsRunArtifact = (runPath: string) =>
  readJsonFixture(runPath, DocumentsRunArtifactSchema);

export const readDocumentsArtifact = (artifactPath: string) =>
  readJsonFixture(artifactPath, DocumentsArtifactSchema);

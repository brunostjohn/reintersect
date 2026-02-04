import { Effect, Layer } from "effect";
import { MeilisearchService, PosthogService, S3Service } from "@/services";
import { createAllDbsLayer } from "./db";
import { WorkflowEngine } from "@effect/workflow";

// Create a mock index that does nothing
const createMockIndex = () => ({
  addDocument: () => Effect.succeed({} as any),
  addDocuments: () => Effect.succeed({} as any),
  deleteDocument: () => Effect.succeed({} as any),
  updateDocument: () => Effect.succeed({} as any),
  updateDocuments: () => Effect.succeed({} as any),
});

// Mock MeilisearchService that does nothing
const MockMeilisearchService = Layer.succeed(MeilisearchService, {
  _tag: "@reintersect/backend/meilisearch/MeilisearchService",
  members: createMockIndex(),
  circles: createMockIndex(),
  posts: createMockIndex(),
  comments: createMockIndex(),
} as unknown as MeilisearchService);

// Mock PosthogService that does nothing
const MockPosthogService = Layer.succeed(PosthogService, {
  _tag: "@reintersect/backend/posthog/PosthogService",
  capture: () => Effect.succeed(undefined as any),
} as unknown as PosthogService);

// Mock S3Service that does nothing
const MockS3Service = Layer.succeed(S3Service, {
  _tag: "@reintersect/backend/s3/S3Service",
  uploadFile: () => Effect.succeed({} as any),
  getFile: () => Effect.succeed({} as any),
} as unknown as S3Service);

// Mock WorkflowEngine that does nothing
const MockWorkflowEngine = Layer.succeed(WorkflowEngine.WorkflowEngine, {
  execute: () => Effect.succeed("mock-execution-id"),
  interrupt: () => Effect.succeed(undefined),
  signal: () => Effect.succeed(undefined),
} as any);

// Create a layer with all mocked external services
export const createServerTestLayer = ({ seed }: { seed: boolean }) => {
  const dbLayer = createAllDbsLayer({ seed });

  return Layer.mergeAll(
    dbLayer,
    MockMeilisearchService,
    MockPosthogService,
    MockWorkflowEngine,
    MockS3Service,
  );
};

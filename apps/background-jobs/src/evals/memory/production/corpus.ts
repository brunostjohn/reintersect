import type {
  MemoryExtractionSource,
  MemoryExtractionWire,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
} from "@reintersect/agent-memory";
import type { ProductionWindow } from "#evals/memory/production/schemas";
import { Path } from "@effect/platform";
import { decodeMemoryExtraction, projectMemorySource } from "@reintersect/agent-memory";
import { Array, Effect } from "effect";
import {
  PRODUCTION_MANIFEST_FILE,
  PRODUCTION_WINDOWS_DIRECTORY,
  readProductionJson,
} from "#evals/memory/production/files";
import { ProductionManifestSchema, ProductionWindowSchema } from "#evals/memory/production/schemas";

const SYNTHETIC_ORGANIZATION_ID = "production-eval-organization";

const CORPUS_READ_CONCURRENCY = 8;

export interface ReadProductionCorpusOptions {
  readonly corpusDir: string;
  readonly limit: number | undefined;
}

export const readProductionCorpus = Effect.fn("evals.memory.production.readCorpus")(function* ({
  corpusDir,
  limit,
}: ReadProductionCorpusOptions) {
  const path = yield* Path.Path;

  const manifest = yield* readProductionJson({
    file: path.join(corpusDir, PRODUCTION_MANIFEST_FILE),
    schema: ProductionManifestSchema,
  });
  const listed = limit === undefined ? manifest.windows : Array.take(manifest.windows, limit);
  const windows = yield* Effect.forEach(
    listed,
    ({ id }) =>
      readProductionJson({
        file: path.join(corpusDir, PRODUCTION_WINDOWS_DIRECTORY, `${id}.json`),
        schema: ProductionWindowSchema,
      }),
    { concurrency: CORPUS_READ_CONCURRENCY },
  );

  return { manifest, windows };
});

export type ProductionCorpus = Effect.Effect.Success<ReturnType<typeof readProductionCorpus>>;

const syntheticId = (kind: string, handle: string) => `production-${kind}-${handle}`;

interface MessageIdentityOptions {
  readonly message: MemoryNewMessageSource;
  readonly window: ProductionWindow;
}

const messageIdentity = ({ message, window }: MessageIdentityOptions): MemoryMessageIdentity => {
  const shared = {
    handle: message.handle,
    authorMemberId: message.from === null ? null : syntheticId("member", message.from),
  };

  return window.sourceKind === "coding_session"
    ? {
        ...shared,
        kind: "codingSession",
        codingSessionId: syntheticId("session", window.id),
        eventId: syntheticId("event", message.handle),
      }
    : {
        ...shared,
        kind: "agentConversation",
        conversationId: syntheticId("conversation", window.id),
        messageId: null,
        eventId: syntheticId("event", message.handle),
      };
};

export const productionWindowSource = (window: ProductionWindow): MemoryExtractionSource => {
  const { modelInput } = window;

  return {
    ...modelInput,
    identities: {
      organizationId: SYNTHETIC_ORGANIZATION_ID,
      members: Array.map([...modelInput.people, ...modelInput.members], ({ handle }) => ({
        handle,
        memberId: syntheticId("member", handle),
      })),
      circleIds: Array.map(modelInput.circles, ({ handle }) => ({
        handle,
        teamId: syntheticId("circle", handle),
      })),
      repositoryIds: Array.map(modelInput.repositories, ({ handle }) => ({
        handle,
        repositoryId: syntheticId("repository", handle),
      })),
      memoryIds: Array.map(modelInput.existingMemories, ({ handle }) => ({
        handle,
        memoryId: syntheticId("memory", handle),
      })),
      messageIds: Array.map(modelInput.newMessages, (message) =>
        messageIdentity({ message, window }),
      ),
    },
  };
};

export interface DecodeProductionWireOptions {
  readonly window: ProductionWindow;
  readonly wire: MemoryExtractionWire;
}

export const decodeProductionWire = ({ window, wire }: DecodeProductionWireOptions) => {
  const source = productionWindowSource(window);
  const { identities, registry } = projectMemorySource(source);

  return {
    source,
    decoded: decodeMemoryExtraction({
      wire,
      source,
      registry,
      identities,
      mode: source.mode,
      now: new Date(window.endedAt),
    }),
  };
};

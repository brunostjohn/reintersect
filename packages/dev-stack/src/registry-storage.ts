import { FileSystem } from "@effect/platform";
import { Effect, Schema } from "effect";
import { STACK_REGISTRY_VERSION, StackRegistry, StackRegistryError } from "#types";

const REGISTRY_FILE_NAME = "registry.json";

const emptyRegistry = (): StackRegistry => ({
  version: STACK_REGISTRY_VERSION,
  leases: [],
});

const registryPath = (stateDirectory: string) => `${stateDirectory}/${REGISTRY_FILE_NAME}`;

const registryFailure = (message: string) => new StackRegistryError({ message });

export const readRegistry = Effect.fn("devStack.readRegistry")(
  function* (stateDirectory: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = registryPath(stateDirectory);
    const exists = yield* fileSystem.exists(path);
    if (!exists) return emptyRegistry();

    const contents = yield* fileSystem.readFileString(path);
    const parsed = yield* Effect.try({
      try: () => JSON.parse(contents),
      catch: () => registryFailure(`Invalid JSON in ${path}`),
    });

    return yield* Schema.decodeUnknown(StackRegistry)(parsed, {
      onExcessProperty: "preserve",
    }).pipe(Effect.mapError(() => registryFailure(`Invalid stack registry in ${path}`)));
  },
  Effect.mapError((error) =>
    error._tag === "StackRegistryError" ? error : registryFailure(error.message),
  ),
);

interface WriteRegistryOptions {
  readonly registry: StackRegistry;
  readonly stateDirectory: string;
}

export const writeRegistry = Effect.fn("devStack.writeRegistry")(
  function* ({ registry, stateDirectory }: WriteRegistryOptions) {
    const fileSystem = yield* FileSystem.FileSystem;
    const target = registryPath(stateDirectory);
    const temporary = `${target}.${process.pid}.tmp`;

    yield* fileSystem.writeFileString(temporary, `${JSON.stringify(registry, undefined, 2)}\n`);
    yield* fileSystem.rename(temporary, target);
  },
  Effect.mapError((error) => registryFailure(error.message)),
);

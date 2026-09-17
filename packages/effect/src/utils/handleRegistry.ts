import { Array, Either, HashSet, Option, pipe, Schema } from "effect";
import {
  type Handle,
  HandleConflictError,
  type HandleEntry,
  type HandleKindSpec,
  type HandleRegistry,
  HandleSchema,
  type HandleSpec,
} from "#utils/handleRegistryTypes";

export * from "#utils/handleRegistryTypes";

const escapedPattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const createHandleSchema = ({ prefix, singleton }: HandleKindSpec) =>
  HandleSchema.pipe(
    Schema.pattern(
      singleton === true
        ? new RegExp(`^${escapedPattern(prefix)}$`)
        : new RegExp(`^${escapedPattern(prefix)}[1-9][0-9]*$`),
    ),
  );

interface HandleNamespace {
  readonly sample: string;
  readonly schema: Schema.Schema<Handle, string>;
}

const namespacesOverlap = (left: HandleNamespace, right: HandleNamespace) =>
  (Schema.is(left.schema)(left.sample) && Schema.is(right.schema)(left.sample)) ||
  (Schema.is(left.schema)(right.sample) && Schema.is(right.schema)(right.sample));

interface AllocateNumberedOptions<K extends string> {
  readonly kind: K;
  readonly prefix: string;
  readonly index: number;
}

export const createHandleRegistry = <K extends string, V>(
  spec: HandleSpec<K>,
): HandleRegistry<K, V> => {
  const kinds = Object.keys(spec) as K[];
  const emptyPrefix = Array.findFirst(kinds, (kind) => spec[kind].prefix.length === 0);

  if (Option.isSome(emptyPrefix)) {
    throw new Error(`Handle registry prefix for kind "${emptyPrefix.value}" must not be empty`);
  }

  const prefixes = Array.map(kinds, (kind) => spec[kind].prefix);
  const schemas = new Map(Array.map(kinds, (kind) => [kind, createHandleSchema(spec[kind])]));
  const namespaces = Array.map(kinds, (kind): HandleNamespace => {
    const namespace = spec[kind];

    return {
      sample: namespace.singleton === true ? namespace.prefix : `${namespace.prefix}1`,
      schema: Option.getOrThrow(Option.fromNullable(schemas.get(kind))),
    };
  });

  const overlappingNamespaces = Array.some(namespaces, (left, index) =>
    Array.some(Array.drop(namespaces, index + 1), (right) => namespacesOverlap(left, right)),
  );

  if (HashSet.size(HashSet.fromIterable(prefixes)) !== prefixes.length || overlappingNamespaces) {
    throw new Error("Handle registry namespaces must not overlap");
  }

  const state = {
    byIdentity: new Map<K, Map<string, Handle>>(),
    byHandle: new Map<string, HandleEntry<K, V>>(),
    nextIndex: new Map<K, number>(),
    order: [] as HandleEntry<K, V>[],
    sealed: false,
  };

  const handleByIdentity = (kind: K, identity: string) =>
    Option.fromNullable(state.byIdentity.get(kind)).pipe(
      Option.flatMap((handles) => Option.fromNullable(handles.get(identity))),
    );

  const assertMutable = () => {
    if (state.sealed) throw new Error("Handle registry is sealed");
  };

  const record = (entry: HandleEntry<K, V>) => {
    const handles = state.byIdentity.get(entry.kind) ?? new Map<string, Handle>();

    handles.set(entry.identity, entry.handle);
    state.byIdentity.set(entry.kind, handles);
    state.byHandle.set(entry.handle, entry);
    state.order.push(entry);
  };

  const schema = (kind: K) =>
    Option.getOrThrowWith(
      Option.fromNullable(schemas.get(kind)),
      () => new Error(`Handle kind "${kind}" is missing from the registry specification`),
    );

  const allocateNumbered = ({ kind, prefix, index }: AllocateNumberedOptions<K>): Handle => {
    const candidate = Schema.decodeSync(schema(kind))(`${prefix}${index}`);

    if (state.byHandle.has(candidate)) {
      return allocateNumbered({ kind, prefix, index: index + 1 });
    }

    state.nextIndex.set(kind, index + 1);
    return candidate;
  };

  const allocate = (kind: K) => {
    const { prefix, singleton } = spec[kind];

    if (singleton !== true) {
      return allocateNumbered({ kind, prefix, index: state.nextIndex.get(kind) ?? 1 });
    }
    if (state.byHandle.has(prefix)) {
      throw new Error(`Handle namespace "${prefix}" already holds its singleton identity`);
    }

    return Schema.decodeSync(schema(kind))(prefix);
  };

  return {
    intern: ({ kind, identity, value }) => {
      assertMutable();

      const existing = handleByIdentity(kind, identity);

      if (Option.isSome(existing)) return existing.value;

      const handle = allocate(kind);

      record({ handle, kind, identity, value });
      return handle;
    },
    registerExplicit: ({ kind, handle, value }) => {
      assertMutable();

      const handleSchema = schema(kind);

      if (!Schema.is(handleSchema)(handle)) {
        return Either.left(new HandleConflictError({ handle, reason: "wrong_namespace" }));
      }
      if (state.byHandle.has(handle)) {
        return Either.left(new HandleConflictError({ handle, reason: "duplicate_handle" }));
      }

      record({ handle, kind, identity: handle, value });
      return Either.right(handle);
    },
    schema,
    resolve: (kind, handle) =>
      pipe(
        Option.fromNullable(state.byHandle.get(handle)),
        Option.filter((entry) => entry.kind === kind),
        Option.map((entry) => entry.value),
      ),
    resolveAny: (handle) =>
      pipe(
        Option.fromNullable(state.byHandle.get(handle)),
        Option.map((entry) => ({ kind: entry.kind, value: entry.value })),
      ),
    handleFor: handleByIdentity,
    handles: (kind) =>
      pipe(
        state.order,
        Array.filterMap((entry) =>
          entry.kind === kind ? Option.some(entry.handle) : Option.none(),
        ),
      ),
    entries: () => Array.fromIterable(state.order),
    seal: () => {
      state.sealed = true;
    },
  };
};

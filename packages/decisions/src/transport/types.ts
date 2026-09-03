import { type Either, type Option, Schema } from "effect";

export const HandleSchema = Schema.String.pipe(Schema.nonEmptyString(), Schema.brand("Handle"));

export type Handle = typeof HandleSchema.Type;

export interface HandleKindSpec {
  readonly prefix: string;
  readonly singleton?: boolean;
}

export type HandleSpec<K extends string> = Readonly<Record<K, HandleKindSpec>>;

export interface HandleEntry<K extends string, V> {
  readonly handle: Handle;
  readonly kind: K;
  readonly identity: string;
  readonly value: V;
}

export class HandleConflictError extends Schema.TaggedError<HandleConflictError>()(
  "HandleConflictError",
  {
    handle: Schema.String,
    reason: Schema.Literal("duplicate_handle", "wrong_namespace"),
  },
) {}

export interface InternHandleOptions<K extends string, V> {
  readonly kind: K;
  readonly identity: string;
  readonly value: V;
}

export interface RegisterExplicitHandleOptions<K extends string, V> {
  readonly kind: K;
  readonly handle: string;
  readonly value: V;
}

export interface HandleRegistry<K extends string, V> {
  readonly intern: (options: InternHandleOptions<K, V>) => Handle;
  readonly registerExplicit: (
    options: RegisterExplicitHandleOptions<K, V>,
  ) => Either.Either<Handle, HandleConflictError>;
  readonly schema: (kind: K) => Schema.Schema<Handle, string>;
  readonly resolve: (kind: K, handle: string) => Option.Option<V>;
  readonly resolveAny: (handle: string) => Option.Option<{ kind: K; value: V }>;
  readonly handleFor: (kind: K, identity: string) => Option.Option<Handle>;
  readonly handles: (kind: K) => readonly Handle[];
  readonly entries: () => readonly HandleEntry<K, V>[];
  readonly seal: () => void;
}

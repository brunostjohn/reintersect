import type { Effect } from "effect";
import {
  type ClientMutatorsUntouched,
  mutators,
  type ServerMutatorsUntouched,
} from "@reintersect/backend/zero";
import {
  type ConnectionState,
  type CustomMutatorDefs,
  type DefaultContext,
  type DefaultSchema,
  type Schema,
  Zero,
  type ZeroOptions,
} from "@rocicorp/zero";
import { watch } from "runed";

type ClientMutatorParentKeys = keyof ClientMutatorsUntouched;
type ServerMutatorParentKeys = keyof ServerMutatorsUntouched;

type AllPossibleClientMutatorSubobjects = {
  [K in ClientMutatorParentKeys]: {
    [K2 in keyof ClientMutatorsUntouched[K]]: ClientMutatorsUntouched[K][K2];
  };
};

// Helper to extract Effect errors from any Effect type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExtractEffectErrors<E> = E extends Effect.Effect<any, infer TErrors, any> ? TErrors : never;

// Extract the mutator definition from client mutators
type ExtractClientMutatorDef<
  T extends ClientMutatorParentKeys,
  U extends keyof ClientMutatorsUntouched[T],
> = ClientMutatorsUntouched[T][U];

// Extract the effect property from a client mutator if it exists
type ExtractClientMutatorEffect<
  T extends ClientMutatorParentKeys,
  U extends keyof ClientMutatorsUntouched[T],
> = ExtractClientMutatorDef<T, U> extends { effect: infer E } ? E : never;

// Extract the return type (Effect) from a client mutator's effect function
type ExtractClientMutatorEffectReturn<
  T extends ClientMutatorParentKeys,
  U extends keyof ClientMutatorsUntouched[T],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
> = ExtractClientMutatorEffect<T, U> extends (...args: any[]) => infer R ? R : never;

// Extract errors from client mutator
type ExtractClientMutatorErrors<
  T extends ClientMutatorParentKeys,
  U extends keyof ClientMutatorsUntouched[T],
> = ExtractEffectErrors<ExtractClientMutatorEffectReturn<T, U>>;

// Extract the mutator definition from server mutators (if T and U exist on server)
type ExtractServerMutatorDef<T, U> = T extends ServerMutatorParentKeys
  ? U extends keyof ServerMutatorsUntouched[T]
    ? ServerMutatorsUntouched[T][U]
    : never
  : never;

// Extract the effect property from a server mutator if it exists
type ExtractServerMutatorEffect<T, U> =
  ExtractServerMutatorDef<T, U> extends { effect: infer E } ? E : never;

// Extract the return type (Effect) from a server mutator's effect function

type ExtractServerMutatorEffectReturn<T, U> =
  ExtractServerMutatorEffect<T, U> extends (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...args: any[]
  ) => infer R
    ? R
    : never;

// Extract errors from server mutator
type ExtractServerMutatorErrors<T, U> = ExtractEffectErrors<ExtractServerMutatorEffectReturn<T, U>>;

// Extract args from client mutator
type ExtractClientMutatorArgs<
  T extends ClientMutatorParentKeys,
  U extends keyof ClientMutatorsUntouched[T],
> =
  ExtractClientMutatorEffect<T, U> extends (options: {
    args: infer TArgs;
    ctx: infer TContext;
  }) => unknown
    ? TArgs
    : never;

type MutatorResultDetailsForMutator<
  T extends ClientMutatorParentKeys,
  U extends keyof ClientMutatorsUntouched[T],
> =
  | { readonly type: "success" }
  | {
      readonly type: "error";
      readonly error:
        | {
            readonly type: "app";
            readonly details: ExtractClientMutatorErrors<T, U>;
          }
        | { readonly type: "zero"; readonly message: string };
    };

type ServerMutatorResultDetailsForMutatorIfExists<
  T extends ServerMutatorParentKeys,
  U extends keyof ServerMutatorsUntouched[T],
> =
  | { readonly type: "success" }
  | {
      readonly type: "error";
      readonly error:
        | {
            readonly type: "app";
            readonly details: ExtractServerMutatorErrors<T, U>;
          }
        | { readonly type: "zero"; readonly message: string };
    };

// This is the state of the Zero instance
// You can reset it on login or logout
export class Z<
  TSchema extends Schema = DefaultSchema,
  MD extends CustomMutatorDefs | undefined = undefined,
  C = DefaultContext,
> {
  #zero: Zero<TSchema, MD, C>;
  #online = $state<ConnectionState>();
  #onlineUnsubscribe?: () => void;

  constructor(z_options: () => ZeroOptions<TSchema, MD, C>) {
    this.#zero = new Zero<TSchema, MD, C>(z_options());

    watch(
      [z_options, () => z_options().context, () => z_options().schema, () => z_options().mutators],
      () => {
        this.build(z_options());
        return () => this.close();
      },
    );
  }

  close() {
    if (this.current) {
      this.#onlineUnsubscribe?.();
      this.current.close();
    }
  }

  get query(): Zero<TSchema, MD, C>["query"] {
    return this.#zero.query;
  }

  get mutators() {
    const zero = this.#zero;

    return new Proxy(mutators as unknown as ClientMutatorsUntouched, {
      get(target, parentKey: keyof ClientMutatorsUntouched) {
        if (!(parentKey in target)) return undefined;

        return new Proxy(
          target[
            parentKey
          ] as unknown as AllPossibleClientMutatorSubobjects[keyof AllPossibleClientMutatorSubobjects],
          {
            get(
              target,
              childKey: keyof AllPossibleClientMutatorSubobjects[keyof AllPossibleClientMutatorSubobjects],
            ) {
              if (!(childKey in target)) return undefined;

              return (args: ExtractClientMutatorArgs<typeof parentKey, typeof childKey>) => {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const { client, server } = zero.mutate((target[childKey] as any)(args));

                // const newClientPromise = client.then((result) => {
                //   if (result.type === "error") {
                //     if (result.error.type === "zero") return result;

                //     const appError = result.error.details;
                //   }

                //   return result;
                // });

                return { client, server };
              };
            },
          },
        );
      },
    }) as unknown as {
      [K in ClientMutatorParentKeys]: {
        [K2 in keyof ClientMutatorsUntouched[K]]: (args: ExtractClientMutatorArgs<K, K2>) => {
          client: Promise<MutatorResultDetailsForMutator<K, K2>>;
          server: K extends ServerMutatorParentKeys
            ? K2 extends keyof ServerMutatorsUntouched[K]
              ? Promise<ServerMutatorResultDetailsForMutatorIfExists<K, K2>>
              : Promise<MutatorResultDetailsForMutator<K, K2>>
            : Promise<MutatorResultDetailsForMutator<K, K2>>;
        };
      };
    };
  }

  get mutate() {
    return this.#zero.mutate;
  }

  get clientID(): string {
    return this.#zero.clientID;
  }

  get userID(): string {
    return this.#zero.userID;
  }

  get online(): ConnectionState | undefined {
    return this.#online;
  }

  /**
   * @deprecated Use direct accessors or methods instead. ie z.query, z.mutate, z.build
   */
  get current(): Zero<TSchema, MD, C> {
    return this.#zero;
  }

  build(z_options: ZeroOptions<TSchema, MD, C>) {
    // Clean up previous subscription if it exists
    this.#onlineUnsubscribe?.();
    // Create new Zero instance
    this.#zero = new Zero<TSchema, MD, C>(z_options);

    // Subscribe to online status changes
    this.#onlineUnsubscribe = this.#zero.connection.state.subscribe((online) => {
      this.#online = online;
    });
  }
}

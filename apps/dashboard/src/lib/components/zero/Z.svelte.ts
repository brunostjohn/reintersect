import {
  Zero,
  type Schema,
  type ZeroOptions,
  type CustomMutatorDefs,
  type TypedView,
  type HumanReadable,
  type DefaultSchema,
  type DefaultContext,
  type ConnectionState,
  type QueryOrQueryRequest,
  type ReadonlyJSONValue,
  type PullRow,
} from "@rocicorp/zero";

// This is the state of the Zero instance
// You can reset it on login or logout
export class Z<
  TSchema extends Schema = DefaultSchema,
  MD extends CustomMutatorDefs | undefined = undefined,
  C = DefaultContext,
> {
  #zero: Zero<TSchema, MD, C> = $state(null!);
  #online = $state<ConnectionState>();
  #onlineUnsubscribe?: () => void;

  constructor(z_options: () => ZeroOptions<TSchema, MD, C>) {
    // watch(
    //   () => z_options,
    //   () => {
    //     console.log("ZERO OPTIONS IN Z", $state.snapshot(z_options()));
    //     this.build($state.snapshot(z_options()));
    //     return () => this.close();
    //   }
    // );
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

  materialize<
    TTable extends keyof TSchema["tables"] & string,
    TInput extends ReadonlyJSONValue | undefined,
    TOutput extends ReadonlyJSONValue | undefined,
    TSchema extends Schema = DefaultSchema,
    TReturn = PullRow<TTable, TSchema>,
    C = DefaultContext,
  >(
    query: QueryOrQueryRequest<TTable, TInput, TOutput, TSchema, TReturn, C>,
    ...args: any
  ): TypedView<HumanReadable<TSchema>> {
    return this.#zero.materialize<TTable, TInput, TOutput, TSchema>(query, ...args);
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

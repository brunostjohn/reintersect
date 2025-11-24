import type { ClientMutators } from "@reintersect/backend/zeroSchema";
import {
  Zero,
  type Schema,
  type ZeroOptions,
  type CustomMutatorDefs,
  type TypedView,
  type HumanReadable,
  type Query as QueryDef,
} from "@rocicorp/zero";

// This is the state of the Zero instance
// You can reset it on login or logout
export class Z<TSchema extends Schema, MD extends CustomMutatorDefs | undefined = undefined> {
  #zero: Zero<TSchema, MD> = $state(null!);
  #online = $state(true);
  #onlineUnsubscribe?: () => void;

  constructor(z_options: () => ZeroOptions<TSchema, MD>) {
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

  get query(): Zero<TSchema, MD>["query"] {
    return this.#zero.query;
  }

  get mutate(): ClientMutators {
    return this.#zero.mutate as ClientMutators;
  }

  get clientID(): string {
    return this.#zero.clientID;
  }

  get userID(): string {
    return this.#zero.userID;
  }

  get online(): boolean {
    return this.#online;
  }

  materialize<TTable extends keyof TSchema["tables"] & string, TReturn>(
    query: QueryDef<TSchema, TTable, TReturn>
  ): TypedView<HumanReadable<TReturn>> {
    return this.#zero.materialize<QueryDef<TSchema, TTable, TReturn>>(query);
  }

  /**
   * @deprecated Use direct accessors or methods instead. ie z.query, z.mutate, z.build
   */
  get current(): Zero<TSchema, MD> {
    return this.#zero;
  }

  build(z_options: ZeroOptions<TSchema, MD>) {
    // Clean up previous subscription if it exists
    this.#onlineUnsubscribe?.();
    // Create new Zero instance
    this.#zero = new Zero(z_options);

    // Subscribe to online status changes
    this.#onlineUnsubscribe = this.#zero.onOnline((online) => {
      this.#online = online;
    });
  }
}

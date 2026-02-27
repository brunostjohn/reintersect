import {
  type ConnectionState,
  type CustomMutatorDefs,
  type DefaultContext,
  type DefaultSchema,
  type Schema,
  Zero,
  type ZeroOptions,
} from "@reintersect/database/zero";
import { watch } from "runed";

export class Z<
  TSchema extends Schema = DefaultSchema,
  MD extends CustomMutatorDefs | undefined = undefined,
  C = DefaultContext,
> {
  #zero: Zero<TSchema, MD, C> | null = $state(null);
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
    if (this.#zero) {
      this.#onlineUnsubscribe?.();
      this.#zero.close();
      this.#zero = null;
    }
  }

  get query(): Zero<TSchema, MD, C>["query"] | undefined {
    return this.#zero?.query;
  }

  get mutate() {
    return (
      this.#zero?.mutate ?? (() => ({ server: Promise.resolve({}), client: Promise.resolve({}) }))
    );
  }

  get clientID(): string | undefined {
    return this.#zero?.clientID;
  }

  get userID(): string | undefined {
    return this.#zero?.userID;
  }

  get online(): ConnectionState | undefined {
    return this.#online;
  }

  /**
   * @deprecated Use direct accessors or methods instead. ie z.query, z?.mutate, z.build
   */
  get current(): Zero<TSchema, MD, C> | null {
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

/** biome-ignore-all lint/style/noNestedTernary: they built it like ts */
import type {
  AnyViewFactory,
  Change,
  Entry,
  ErroredQuery,
  Format,
  Input,
  Node,
  Output,
  Query,
  QueryErrorDetails,
  QueryResultDetails,
  Stream,
  TTL,
  ZeroSchema,
} from "@reintersect/database/zero";
import {
  applyChange,
  ChangeType,
  idSymbol,
  skipYields,
  type ViewChange,
} from "@reintersect/database/zero/internals";

export type State = [Entry, QueryResultDetails];

// still solidjs
export function isWrappable(obj: any) {
  return (
    obj != null &&
    typeof obj === "object" &&
    (Object.getPrototypeOf(obj) === Object.prototype || Array.isArray(obj))
  );
}

// more solidjs code
export function setProperty(state: any, property: PropertyKey, value: any, force?: boolean) {
  if (!force && state[property] === value) return;
  if (value === undefined) {
    delete state[property];
  } else state[property] = value;
}

type ReconcileOptions = {
  key?: string | null;
  merge?: boolean;
};

// Diff method for setStore - taken straight from solidjs
export function reconcile<T extends U, U extends object>(
  value: T,
  options: ReconcileOptions = {},
): (state: U) => T {
  return (state) => {
    if (!(isWrappable(state) && isWrappable(value))) return value;
    const targetKeys = Object.keys(value) as (keyof T)[];
    for (let i = 0, len = targetKeys.length; i < len; i++) {
      const key = targetKeys[i];
      setProperty(state, key, value[key]);
    }
    const previousKeys = Object.keys(state) as (keyof T)[];
    for (let i = 0, len = previousKeys.length; i < len; i++) {
      if (value[previousKeys[i]] === undefined) setProperty(state, previousKeys[i], undefined);
    }
    return state as T;
  };
}

export function produce<T>(fn: (state: T) => void): (state: T) => T {
  return (state) => {
    if (isWrappable(state)) fn(state);
    return state;
  };
}

export const COMPLETE: QueryResultDetails = Object.freeze({ type: "complete" });
export const UNKNOWN: QueryResultDetails = Object.freeze({ type: "unknown" });
const emptyArray = Object.freeze([]);

export class SvelteView implements Output {
  readonly #input: Input;
  readonly #format: Format;
  readonly #onDestroy: () => void;
  readonly #retry: () => void;

  #state = $state<State>();
  #overridenState = $state<State>();
  #overriden = $state(false);

  // Optimization: if the store is currently empty we build up
  // the view on a plain old JS object stored at #builderRoot, and return
  // that for the new state on transaction commit.  This avoids building up
  // large views from scratch via solid produce.  The proxy object used by
  // solid produce is slow and in this case we don't care about solid tracking
  // the fine grained changes (everything has changed, it's all new).  For a
  // test case with a view with 3000 rows, each row having 2 children, this
  // optimization reduced #applyChanges time from 743ms to 133ms.
  #builderRoot: Entry | undefined;
  #pendingChanges: ViewChange[] = [];
  readonly #updateTTL: (ttl: TTL) => void;

  #refCount = $state(0);

  // biome-ignore lint/complexity/useMaxParams: needs to match the internals
  constructor(
    input: Input,
    onTransactionCommit: (cb: () => void) => void,
    format: Format,
    onDestroy: () => void,
    queryComplete: true | ErroredQuery | Promise<true>,
    updateTTL: (ttl: TTL) => void,
    retry: () => void,
  ) {
    this.#input = input;
    onTransactionCommit(this.#onTransactionCommit);
    this.#format = format;
    this.#onDestroy = onDestroy;
    this.#updateTTL = updateTTL;
    this.#retry = retry;

    input.setOutput(this);

    let initialRoot = this.#createEmptyRoot();
    initialRoot = this.#applyChangesToRoot(
      skipYields(input.fetch({})),
      (node) => ({ type: "add", node }),
      initialRoot,
    );

    this.#setStateWithFn(
      reconcile(
        [
          initialRoot,
          queryComplete === true
            ? COMPLETE
            : "error" in queryComplete
              ? this.#makeError(queryComplete)
              : UNKNOWN,
        ],
        {
          // solidjs's types want a string, but a symbol works
          key: idSymbol as unknown as string,
        },
      ),
    );

    if (isEmptyRoot(initialRoot)) {
      this.#builderRoot = this.#createEmptyRoot();
    }

    if (queryComplete !== true && !("error" in queryComplete)) {
      void queryComplete
        .then(() => {
          this.#setStateWithFn((prev) => [prev[0], COMPLETE]);
        })
        .catch((error: ErroredQuery) => {
          this.#setStateWithFn((prev) => [prev[0], this.#makeError(error)]);
        });
    }
  }

  #setStateWithFn(fn: (state: State) => State) {
    this.#setState(fn(this.#state!));
  }

  #setState(state: State) {
    this.#state = state;
  }

  #setStateByKeyWithFn(key: number, fn: (state: Entry) => Entry) {
    if (!this.#state) return;
    // set the state of a key inside the state object
    this.#state[key] = fn(this.#state[key] as Entry);
  }

  #makeError(error: ErroredQuery): QueryErrorDetails {
    const message = error.message ?? "An unknown error occurred";
    return {
      type: "error",
      retry: this.#retry,
      refetch: this.#retry,
      error: {
        type: error.error,
        message,
        ...(error.details ? { details: error.details } : {}),
      },
    };
  }

  destroy(): void {
    this.#onDestroy();
  }

  push(change: Change) {
    // Delay updating the solid store state until the transaction commit
    // (because each update of the solid store is quite expensive).  If
    // this.#builderRoot is defined apply the changes to it (we are building
    // from an empty root), otherwise queue the changes to be applied
    // using produce at the end of the transaction but read the relationships
    // now as they are only valid to read when the push is received.
    const materialized = materializeRelationships(change);
    if (this.#builderRoot) {
      this.#builderRoot = this.#applyChangeToRoot(materialized, this.#builderRoot);
    } else {
      this.#pendingChanges.push(materialized);
    }
    return emptyArray;
  }

  #applyChangesToRoot<T>(changes: Iterable<T>, mapper: (v: T) => ViewChange, root: Entry): Entry {
    let updatedRoot = root;
    for (const change of changes) {
      updatedRoot = this.#applyChangeToRoot(mapper(change), updatedRoot);
    }
    return updatedRoot;
  }

  #applyChangeToRoot(change: ViewChange, root: Entry): Entry {
    return applyChange(root, change, this.#input.getSchema(), "", this.#format, true /* withIDs */);
  }

  #createEmptyRoot(): Entry {
    return {
      "": this.#format.singular ? undefined : [],
    };
  }

  updateTTL(ttl: TTL): void {
    this.#updateTTL(ttl);
  }

  // THIS IS A BIT SUSPICIOUS
  #applyChanges<T>(changes: Iterable<T>, mapper: (v: T) => ViewChange): void {
    this.#setStateWithFn(
      produce((draftState) => {
        draftState[0] = this.#applyChangesToRoot<T>(changes, mapper, draftState[0]);
        if (isEmptyRoot(draftState[0])) {
          this.#builderRoot = this.#createEmptyRoot();
        }
      }),
    );
  }

  #onTransactionCommit = () => {
    const builderRoot = this.#builderRoot;
    if (builderRoot) {
      if (!isEmptyRoot(builderRoot)) {
        this.#setStateByKeyWithFn(
          0,
          reconcile(builderRoot, {
            // solidjs's types want a string, but a symbol works
            key: idSymbol as unknown as string,
          }),
        );
        this.#setStateWithFn((prev) => [builderRoot, prev[1]]);
        this.#builderRoot = undefined;
      }
    } else {
      try {
        this.#applyChanges(this.#pendingChanges, (c) => c);
      } finally {
        this.#pendingChanges = [];
      }
    }
  };

  get current() {
    if (this.#overriden) {
      return this.#overridenState?.[0]?.[""];
    }

    return this.#state?.[0]?.[""];
  }

  get details() {
    if (this.#overriden) {
      return this.#overridenState?.[1];
    }

    return this.#state?.[1];
  }

  get refCount() {
    return this.#refCount;
  }

  get overriden() {
    return this.#overriden;
  }

  ref() {
    this.#refCount++;
  }

  unref() {
    this.#refCount--;
  }

  overrideLoading() {
    this.#overridenState = [this.#createEmptyRoot(), { type: "unknown" }];
    this.#overriden = true;
  }

  overrideIncomplete() {
    this.#overridenState = [this.#state?.[0] ?? this.#createEmptyRoot(), { type: "unknown" }];
    this.#overriden = true;
  }

  overrideError() {
    this.#overridenState = [
      this.#createEmptyRoot(),
      this.#makeError({
        error: "app",
        message: "Fake error",
        id: "fake-error",
        name: "Fake error",
      }),
    ];
    this.#overriden = true;
  }

  overrideEmpty() {
    this.#overridenState = [this.#createEmptyRoot(), { type: "complete" }];
    this.#overriden = true;
  }

  resetToOriginal() {
    this.#overriden = false;
    this.#overridenState = undefined;
  }
}

function materializeRelationships(change: Change): ViewChange {
  const [type, node, extra] = change;
  switch (type) {
    case ChangeType.ADD:
      return { type: "add", node: materializeNodeRelationships(node) };
    case ChangeType.REMOVE:
      return { type: "remove", node: materializeNodeRelationships(node) };
    case ChangeType.CHILD: {
      const child = extra as { relationshipName: string; change: Change };
      return {
        type: "child",
        node: { row: node.row },
        child: {
          relationshipName: child.relationshipName,
          change: materializeRelationships(child.change),
        },
      };
    }
    case ChangeType.EDIT: {
      const oldNode = extra as Node;
      return {
        type: "edit",
        node: { row: node.row },
        oldNode: { row: oldNode.row },
      };
    }
    default:
      throw new Error(`Unknown change type: ${type}`);
  }
}

function materializeNodeRelationships(node: Node): Node {
  const relationships: Record<string, () => Stream<Node>> = {};
  for (const relationship in node.relationships) {
    const materialized: Node[] = [];
    for (const n of skipYields(node.relationships[relationship]())) {
      materialized.push(materializeNodeRelationships(n));
    }
    relationships[relationship] = () => materialized;
  }
  return {
    row: node.row,
    relationships,
  };
}

function isEmptyRoot(entry: Entry) {
  const data = entry[""];
  return data === undefined || (Array.isArray(data) && data.length === 0);
}

export function createSvelteViewFactory(retry?: () => void) {
  function svelteViewFactory<
    TTable extends keyof TSchema["tables"] & string,
    TSchema extends ZeroSchema,
    TReturn,
    // biome-ignore lint/complexity/useMaxParams: no control over this
  >(
    _query: Query<TTable, TSchema, TReturn>,
    input: Input,
    format: Format,
    onDestroy: () => void,
    onTransactionCommit: (cb: () => void) => void,
    queryComplete: true | ErroredQuery | Promise<true>,
    updateTTL: (ttl: TTL) => void,
  ) {
    return new SvelteView(
      input,
      onTransactionCommit,
      format,
      onDestroy,
      queryComplete,
      updateTTL,
      retry || (() => {}),
    );
  }

  svelteViewFactory satisfies AnyViewFactory;

  return svelteViewFactory;
}

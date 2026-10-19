import type {
  AST,
  CustomQueryID,
  PrimaryKey,
  ReadonlyJSONValue,
  SchemaValue,
  Source,
  TTL,
} from "@reintersect/database/zero";
import {
  assert,
  type CommitListener,
  createSilentLogContext,
  deepEqual,
  type GotCallback,
  type LogConfig,
  MemorySource,
  QueryDelegateBase,
} from "@reintersect/database/zero/internals";
import {
  commentSchema,
  issueLabelSchema,
  issueSchema,
  labelSchema,
  revisionSchema,
  userSchema,
} from "./schemas";

const testLogConfig: LogConfig = {
  format: "text",
  level: "debug",
  ivmSampling: 0,
  slowRowThreshold: 0,
  slowHydrateThreshold: 0,
  slowAdvanceThreshold: 0,
  planWarningRowThreshold: 0,
  planWarningCostThreshold: 0,
  queryStatsIntervalSeconds: 0,
};

type SourceFactory = (
  lc: any,
  logConfig: LogConfig,
  tableName: string,
  columns: Record<string, SchemaValue>,
  primaryKey: PrimaryKey,
  // @ts-expect-error - infer ts
) => Source;

const createSource: SourceFactory = (
  logContext: any,
  logConfig: LogConfig,
  tableName: string,
  columns: Record<string, SchemaValue>,
  primaryKey: PrimaryKey,
  // @ts-expect-error - who gaf
): Source => {
  const { sourceFactory } = globalThis as {
    sourceFactory?: SourceFactory;
  };
  if (sourceFactory) {
    return sourceFactory(logContext, logConfig, tableName, columns, primaryKey);
  }

  return new MemorySource(tableName, columns, primaryKey);
};

const lc = createSilentLogContext();

type Entry = {
  ast: AST | undefined;
  name: string | undefined;
  args: readonly ReadonlyJSONValue[] | undefined;
  ttl: TTL;
};
interface QueryDelegateOptions<TContext> {
  // @ts-expect-error - infer ts
  sources?: Record<string, Source> | undefined;
  callGot?: boolean | undefined;
  context?: TContext | undefined;
  pipelinesReady?: boolean | undefined;
}

export class QueryDelegateImpl<TContext = undefined> extends QueryDelegateBase {
  // @ts-expect-error - infer ts
  readonly #sources: Record<string, Source> = makeSources();
  readonly #commitListeners: Set<CommitListener> = new Set();
  readonly #pendingPipelineAttaches: Set<() => () => void> = new Set();

  readonly addedServerQueries: Entry[] = [];
  readonly gotCallbacks: (GotCallback | undefined)[] = [];
  synchronouslyCallNextGotCallback = false;
  callGot = false;
  #pipelinesReady = true;
  readonly defaultQueryComplete = false;
  readonly enableNotExists = true; // Allow NOT EXISTS in tests

  constructor({
    sources = makeSources(),
    callGot = false,
    pipelinesReady = true,
  }: QueryDelegateOptions<TContext> = {}) {
    super();
    this.#sources = sources;
    this.callGot = callGot;
    this.#pipelinesReady = pipelinesReady;
  }

  override get pipelinesReady() {
    return this.#pipelinesReady;
  }

  batchViewUpdates<T>(applyViewUpdates: () => T): T {
    return applyViewUpdates();
  }

  onTransactionCommit(listener: CommitListener): () => void {
    this.#commitListeners.add(listener);
    return () => {
      this.#commitListeners.delete(listener);
    };
  }

  onPipelinesReady(attach: () => () => void): () => void {
    this.#pendingPipelineAttaches.add(attach);
    return () => {
      this.#pendingPipelineAttaches.delete(attach);
    };
  }

  attachDeferredPipelines(): () => void {
    const releases = [...this.#pendingPipelineAttaches].map((attach) => attach());
    this.#pendingPipelineAttaches.clear();
    return () => {
      this.#pipelinesReady = true;
      for (const release of releases) {
        release();
      }
    };
  }

  mapAst(ast: AST): AST {
    return ast;
  }

  commit() {
    for (const listener of this.#commitListeners) {
      listener();
    }
  }

  addCustomQuery(
    ast: AST,
    customQueryID: CustomQueryID,
    ttl: TTL,
    gotCallback?: GotCallback,
  ): () => void {
    return this.#addQuery({ ast, ttl, ...customQueryID }, gotCallback);
  }

  addServerQuery(ast: AST, ttl: TTL, gotCallback?: GotCallback): () => void {
    return this.#addQuery({ ast, name: undefined, args: undefined, ttl }, gotCallback);
  }

  #addQuery(entry: Entry, gotCallback?: GotCallback) {
    this.addedServerQueries.push(entry);
    this.gotCallbacks.push(gotCallback);
    if (this.callGot) {
      void Promise.resolve().then(() => {
        gotCallback?.(true);
      });
    } else {
      if (this.synchronouslyCallNextGotCallback) {
        this.synchronouslyCallNextGotCallback = false;
        gotCallback?.(true);
      }
    }
    return () => {};
  }

  updateServerQuery(ast: AST, ttl: TTL): void {
    const query = this.addedServerQueries.find(({ ast: otherAST }) => deepEqual(otherAST, ast));
    assert(query, "Query not found");
    query.ttl = ttl;
  }

  updateCustomQuery(customQueryID: CustomQueryID, ttl: TTL): void {
    const query = this.addedServerQueries.find(
      ({ name, args }) =>
        name === customQueryID.name && (args === undefined || deepEqual(args, customQueryID.args)),
    );
    assert(query, "Query not found");
    query.ttl = ttl;
  }

  // @ts-expect-error - infer ts
  getSource(name: string): Source {
    return this.#sources[name];
  }

  callAllGotCallbacks() {
    for (const gotCallback of this.gotCallbacks) {
      gotCallback?.(true);
    }
    this.gotCallbacks.length = 0;
  }
}

function makeSources() {
  const { user, issue, comment, revision, label, issueLabel } = {
    user: userSchema,
    issue: issueSchema,
    comment: commentSchema,
    revision: revisionSchema,
    label: labelSchema,
    issueLabel: issueLabelSchema,
  };

  return {
    user: createSource(lc, testLogConfig, "user", user.columns, user.primaryKey),
    issue: createSource(lc, testLogConfig, "issue", issue.columns, issue.primaryKey),
    comment: createSource(lc, testLogConfig, "comment", comment.columns, comment.primaryKey),
    revision: createSource(lc, testLogConfig, "revision", revision.columns, revision.primaryKey),
    label: createSource(lc, testLogConfig, "label", label.columns, label.primaryKey),
    issueLabel: createSource(
      lc,
      testLogConfig,
      "issueLabel",
      issueLabel.columns,
      issueLabel.primaryKey,
    ),
  };
}

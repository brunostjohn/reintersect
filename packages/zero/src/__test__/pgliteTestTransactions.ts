import { PGlite, type QueryOptions, type Results, type Transaction } from "@electric-sql/pglite";
import { query as queryTemplate } from "@electric-sql/pglite/template";

type Task<T> = () => Promise<T>;

type SettingSnapshot = Map<string, string | null>;

const RELEASE_DRAIN_TIMEOUT_MS = 5000;
const SET_TRANSACTION_STATEMENT =
  /^\s*SET\s+TRANSACTION\s+ISOLATION\s+LEVEL\s+(?:SERIALIZABLE|REPEATABLE\s+READ|READ\s+COMMITTED|READ\s+UNCOMMITTED)\s*;?\s*$/i;
const SET_LOCAL_SETTING =
  /\bSET\s+LOCAL\s+(TIME\s+ZONE|[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)?)/gi;
const SET_CONFIG_CALL = /set_config\s*\(\s*('([^']+)'|\$(\d+))\s*,[^,]*,\s*(true|\$(\d+))\s*\)/gi;
const NON_CODE_SQL =
  /\$([A-Za-z_][A-Za-z_0-9]*)?\$[\s\S]*?\$\1\$|(?<![A-Za-z0-9_])[Ee]'(?:[^'\\]|\\[\s\S]|'')*'|'(?:[^']|'')*'|"(?:[^"]|"")*"|--[^\n]*|\/\*[\s\S]*?\*\//g;
const TRANSACTION_CONTROL_STATEMENT =
  /(^|;)\s*(BEGIN|START\s+TRANSACTION|COMMIT|END|ABORT|ROLLBACK|PREPARE\s+TRANSACTION)\b(?!\s+(?:(?:TRANSACTION|WORK)\s+)?TO\b)/i;

const transactionLocalSettingNames = (sql: string, params: unknown[] = []) => {
  const fromSetLocal = Array.from(sql.matchAll(SET_LOCAL_SETTING), (match) =>
    /^TIME\s+ZONE$/i.test(match[1]) ? "TimeZone" : match[1],
  );
  const fromSetConfig = Array.from(sql.matchAll(SET_CONFIG_CALL), (match) => {
    const isLocal = match[5] === undefined ? true : params[Number(match[5]) - 1] === true;
    const name = match[3] === undefined ? match[2] : params[Number(match[3]) - 1];

    return isLocal ? name : undefined;
  });

  return [...fromSetLocal, ...fromSetConfig].filter(
    (name): name is string => typeof name === "string",
  );
};

const assertNoTransactionControl = (sql: string) => {
  const code = sql.replace(NON_CODE_SQL, " ");
  if (TRANSACTION_CONTROL_STATEMENT.test(code)) {
    throw new Error(
      "Transaction control statements are not allowed inside the shared test transaction; use pglite.transaction() instead",
    );
  }
};

class AsyncMutex {
  #tail: Promise<unknown> = Promise.resolve();

  runExclusive<T>(task: Task<T>): Promise<T> {
    const run = this.#tail.then(task, task);
    this.#tail = run.then(
      () => undefined,
      () => undefined,
    );

    return run;
  }
}

export type ReleaseTestTransaction = () => Promise<void>;

const outsideTestTransaction = () =>
  new Error(
    "A statement ran outside any test transaction. Work that outlives its test (an un-awaited promise, a timer, a forked fiber) would otherwise commit into the shared database",
  );

const staleGeneration = () =>
  new Error(
    "A statement from a test whose transaction was already rolled back tried to run; it would have leaked into a later test",
  );

export class TransactionalTestPGlite extends PGlite {
  #exclusive = new AsyncMutex();
  #savepointCounter = 0;
  #holders = 0;
  readonly #liveSavepoints: string[] = [];
  #generation = 0;
  #sealed = false;

  get inTestTransaction() {
    return this.#holders > 0;
  }

  async beginTestTransaction(): Promise<ReleaseTestTransaction> {
    const savepoint = this.#holders === 0 ? undefined : this.#nextSavepoint();
    this.#holders += 1;
    this.#sealed = true;
    if (savepoint !== undefined) this.#liveSavepoints.push(savepoint);
    await this.#exclusive
      .runExclusive(() => super.exec(savepoint === undefined ? "BEGIN" : `SAVEPOINT ${savepoint}`))
      .catch((error: unknown) => {
        this.#holders -= 1;
        if (savepoint !== undefined) {
          this.#liveSavepoints.splice(this.#liveSavepoints.indexOf(savepoint), 1);
        }
        throw error;
      });

    const state = { released: false };
    return async () => {
      if (state.released) return;
      state.released = true;
      this.#holders -= 1;
      if (savepoint !== undefined) {
        await this.#drainTestWork(() => this.#rollbackToHolderSavepoint(savepoint));
      }
      if (this.#holders === 0) await this.#rollbackTestTransaction();
    };
  }

  async #rollbackTestTransaction() {
    this.#liveSavepoints.length = 0;
    await this.#drainTestWork(() => super.exec("ROLLBACK"));
  }

  async #drainTestWork(task: Task<unknown>) {
    const generation = this.#generation;
    const drained = this.#exclusive
      .runExclusive(async () => {
        if (this.#generation === generation) await task();
      })
      .then(() => true);
    const timer = { id: undefined as ReturnType<typeof setTimeout> | undefined };
    const timedOut = new Promise<false>((resolve) => {
      timer.id = setTimeout(() => resolve(false), RELEASE_DRAIN_TIMEOUT_MS);
    });

    const rolledBack = await Promise.race([drained, timedOut]);
    clearTimeout(timer.id);
    if (rolledBack) return;

    this.#generation += 1;
    this.#liveSavepoints.length = 0;
    this.#exclusive = new AsyncMutex();
    await super.exec("ROLLBACK");
    throw new Error(
      `The test transaction did not drain within ${RELEASE_DRAIN_TIMEOUT_MS} ms; a statement or pglite.transaction() callback was still running when the test finished`,
    );
  }

  #runInTestTransaction<T>(task: Task<T>): Promise<T> {
    const generation = this.#generation;

    return this.#exclusive.runExclusive(() => {
      if (this.#generation !== generation) throw staleGeneration();
      return task();
    });
  }

  #outsideTestTransaction<T>(run: Task<T>): Promise<T> {
    if (this.#sealed) return Promise.reject(outsideTestTransaction());
    return run();
  }

  override async query<T>(
    query: string,
    params?: unknown[],
    options?: QueryOptions,
  ): Promise<Results<T>> {
    if (this.#holders === 0) {
      return await this.#outsideTestTransaction(() => super.query<T>(query, params, options));
    }
    if (SET_TRANSACTION_STATEMENT.test(query)) return { rows: [], fields: [] };
    assertNoTransactionControl(query);

    return await this.#runInTestTransaction(() =>
      this.#guarded(query, params, () => super.query<T>(query, params, options)),
    );
  }

  override async exec(query: string, options?: QueryOptions): Promise<Array<Results>> {
    if (this.#holders === 0) {
      return await this.#outsideTestTransaction(() => super.exec(query, options));
    }
    if (SET_TRANSACTION_STATEMENT.test(query)) return [];
    assertNoTransactionControl(query);

    return await this.#runInTestTransaction(() =>
      this.#guarded(query, [], () => super.exec(query, options)),
    );
  }

  override sql<T>(sqlStrings: TemplateStringsArray, ...params: unknown[]): Promise<Results<T>> {
    const { query, params: actualParams } = queryTemplate(sqlStrings, ...params);

    return this.query<T>(query, actualParams);
  }

  override transaction<T>(callback: (tx: Transaction) => Promise<T>): Promise<T> {
    if (this.#holders === 0) return this.#outsideTestTransaction(() => super.transaction(callback));

    return this.#runInTestTransaction(() => this.#savepointTransaction(callback));
  }

  async #rollbackToHolderSavepoint(savepoint: string) {
    const index = this.#liveSavepoints.indexOf(savepoint);
    if (index === -1) return;
    await super.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    this.#liveSavepoints.splice(index);
  }

  #nextSavepoint() {
    this.#savepointCounter += 1;

    return `rei_test_sp_${this.#savepointCounter}`;
  }

  async #guarded<T>(sql: string, params: unknown[] | undefined, run: Task<T>): Promise<T> {
    const settings: SettingSnapshot = new Map();
    await this.#rememberLocalSettings(settings, sql, params);
    const savepoint = this.#nextSavepoint();
    await super.exec(`SAVEPOINT ${savepoint}`);

    try {
      const result = await run();
      await super.exec(`RELEASE SAVEPOINT ${savepoint}`);
      await this.#restoreLocalSettings(settings);

      return result;
    } catch (error) {
      await super.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      throw error;
    }
  }

  async #savepointTransaction<T>(callback: (tx: Transaction) => Promise<T>): Promise<T> {
    const settings: SettingSnapshot = new Map();
    const savepoint = this.#nextSavepoint();
    await super.exec(`SAVEPOINT ${savepoint}`);

    const state = { closed: false };
    const generation = this.#generation;
    const checkClosed = () => {
      if (this.#generation !== generation) throw staleGeneration();
      if (state.closed) throw new Error("Transaction is closed");
    };

    const tx: Transaction = {
      query: async <R>(query: string, params?: unknown[], options?: QueryOptions) => {
        checkClosed();
        if (SET_TRANSACTION_STATEMENT.test(query)) return { rows: [], fields: [] };
        assertNoTransactionControl(query);
        await this.#rememberLocalSettings(settings, query, params);

        return await super.query<R>(query, params, options);
      },
      sql: async <R>(sqlStrings: TemplateStringsArray, ...params: unknown[]) => {
        checkClosed();
        const { query, params: actualParams } = queryTemplate(sqlStrings, ...params);
        if (SET_TRANSACTION_STATEMENT.test(query)) return { rows: [], fields: [] };
        assertNoTransactionControl(query);
        await this.#rememberLocalSettings(settings, query, actualParams);

        return await super.query<R>(query, actualParams);
      },
      exec: async (query: string, options?: QueryOptions) => {
        checkClosed();
        if (SET_TRANSACTION_STATEMENT.test(query)) return [];
        assertNoTransactionControl(query);
        await this.#rememberLocalSettings(settings, query);

        return await super.exec(query, options);
      },
      rollback: async () => {
        checkClosed();
        state.closed = true;
        await super.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      },
      listen: async (channel: string, listener: (payload: string) => void) => {
        checkClosed();

        return await this.listen(channel, listener, tx);
      },
      get closed() {
        return state.closed;
      },
    };

    try {
      const result = await callback(tx);
      if (this.#generation !== generation) throw staleGeneration();
      if (!state.closed) {
        state.closed = true;
        await this.#releaseOrRollback(savepoint);
        await this.#restoreLocalSettings(settings);
      }

      return result;
    } catch (error) {
      if (!state.closed && this.#generation === generation) {
        state.closed = true;
        await super.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      }
      throw error;
    }
  }

  async #rememberLocalSettings(snapshot: SettingSnapshot, sql: string, params?: unknown[]) {
    const names = transactionLocalSettingNames(sql, params).filter((name) => !snapshot.has(name));
    for (const name of names) {
      const result = await super.query<{ setting: string | null }>(
        "SELECT current_setting($1, true) AS setting",
        [name],
      );
      const setting = result.rows[0]?.setting ?? null;
      if (setting !== null || name.includes(".")) snapshot.set(name, setting);
    }
  }

  async #restoreLocalSettings(snapshot: SettingSnapshot) {
    for (const [name, setting] of snapshot) {
      await super.query("SELECT set_config($1, $2, true)", [name, setting ?? ""]);
    }
  }

  async #releaseOrRollback(savepoint: string) {
    try {
      await super.exec(`RELEASE SAVEPOINT ${savepoint}`);
    } catch {
      await super.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    }
  }
}

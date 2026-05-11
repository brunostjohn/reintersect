import type { CacheConfig } from "drizzle-orm/cache/core/types";
import { Cache, type MutationOption } from "drizzle-orm/cache/core";
import { entityKind, is } from "drizzle-orm/entity";
import { getTableName, Table } from "drizzle-orm/table";

interface CacheRedisClient {
  send(command: string, args: readonly (string | number)[]): Promise<unknown>;
}

const DEFAULT_TTL_SECONDS = 60;

const PREFIX = {
  value: "drizzle:v:",
  noAutoInv: "drizzle:nai:",
  table: "drizzle:t:",
} as const;

const toArray = <T>(input: T | T[] | undefined): T[] => {
  if (!input) return [];
  return Array.isArray(input) ? input : [input];
};

const resolveTtl = (config: CacheConfig | undefined, fallback: number): number => {
  if (config?.ex) return config.ex;
  if (config?.px) return Math.ceil(config.px / 1000);
  return fallback;
};

class BunRedisCache extends Cache {
  static [entityKind] = "BunRedisCache";

  private globalTtlSeconds: number;
  private useGlobally: boolean;

  constructor(
    private redis: CacheRedisClient,
    config?: CacheConfig,
    useGlobally = false,
  ) {
    super();
    this.globalTtlSeconds = resolveTtl(config, DEFAULT_TTL_SECONDS);
    this.useGlobally = useGlobally;
  }

  strategy(): "explicit" | "all" {
    return this.useGlobally ? "all" : "explicit";
  }

  async get(
    key: string,
    _tables: string[],
    _isTag: boolean,
    isAutoInvalidate?: boolean,
  ): Promise<any[] | undefined> {
    const prefix = !isAutoInvalidate ? PREFIX.noAutoInv : PREFIX.value;
    const raw = (await this.redis.send("GET", [`${prefix}${key}`])) as string | null;
    if (raw === null || raw === undefined) return undefined;
    return JSON.parse(raw);
  }

  // biome-ignore lint/complexity/useMaxParams: drizzle-orm Cache interface requires 5 params
  async put(
    key: string,
    response: any,
    tables: string[],
    _isTag: boolean,
    config?: CacheConfig,
  ): Promise<void> {
    const isAutoInvalidate = tables.length !== 0;
    const ttl = resolveTtl(config, this.globalTtlSeconds);
    const prefix = isAutoInvalidate ? PREFIX.value : PREFIX.noAutoInv;
    const fullKey = `${prefix}${key}`;

    await this.redis.send("SET", [fullKey, JSON.stringify(response), "EX", ttl]);

    if (isAutoInvalidate) {
      await Promise.all(
        tables.map((table) => this.redis.send("SADD", [`${PREFIX.table}${table}`, fullKey])),
      );
    }
  }

  async onMutate(params: MutationOption): Promise<void> {
    const tags = toArray(params.tags);
    const rawTables = toArray(params.tables);

    const tableNames = rawTables.map((table) =>
      is(table, Table) ? getTableName(table) : (table as string),
    );

    if (tags.length > 0) {
      const tagKeys = tags.flatMap((tag) => [`${PREFIX.value}${tag}`, `${PREFIX.noAutoInv}${tag}`]);
      await this.redis.send("DEL", tagKeys);
    }

    if (tableNames.length > 0) {
      const keysToDelete: string[] = [];
      const trackingKeys = tableNames.map((t) => `${PREFIX.table}${t}`);

      for (const trackingKey of trackingKeys) {
        const members = (await this.redis.send("SMEMBERS", [trackingKey])) as string[];
        if (members && members.length > 0) {
          keysToDelete.push(...members);
        }
        keysToDelete.push(trackingKey);
      }

      if (keysToDelete.length > 0) {
        await this.redis.send("DEL", keysToDelete);
      }
    }
  }
}

interface BunRedisCacheOptions {
  redis: CacheRedisClient;
  config?: CacheConfig;
  global?: boolean;
}

const bunRedisCache = ({ redis, config, global = false }: BunRedisCacheOptions): BunRedisCache =>
  new BunRedisCache(redis, config, global);

export { BunRedisCache, bunRedisCache, type CacheRedisClient };

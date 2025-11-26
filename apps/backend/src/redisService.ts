import { Effect, Context, Layer, Data } from "effect";
import type { Redis as RedisType, ClusterNode, ClusterOptions } from "ioredis";
import { ResourceService } from "./resource";
import { dev } from "./dev";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;

export class RedisError extends Data.TaggedError("RedisError")<{
  readonly originalError: Error;
  readonly message: string;
}> {}

// Helper type for methods that can return various types
type RedisResult<T> = Effect.Effect<T, RedisError>;

// Helper type for methods that return buffers
type BufferResult<T> = Effect.Effect<T, RedisError>;

export class RedisService extends Context.Tag("RedisService")<
  RedisService,
  {
    // String operations
    get: (key: string) => RedisResult<string | null>;
    getBuffer: (key: string) => BufferResult<Buffer | null>;
    set: (key: string, value: string | number | Buffer) => RedisResult<"OK">;
    setex: (key: string, seconds: number, value: string | number | Buffer) => RedisResult<"OK">;
    psetex: (
      key: string,
      milliseconds: number,
      value: string | number | Buffer
    ) => RedisResult<"OK">;
    setnx: (key: string, value: string | number | Buffer) => RedisResult<number>;
    setbit: (key: string, offset: number, value: string | number) => RedisResult<number>;
    getbit: (key: string, offset: number) => RedisResult<number>;
    getrange: (key: string, start: number, end: number) => RedisResult<string>;
    getrangeBuffer: (key: string, start: number, end: number) => BufferResult<Buffer>;
    getset: (key: string, value: string | number | Buffer) => RedisResult<string | null>;
    getsetBuffer: (key: string, value: string | number | Buffer) => BufferResult<Buffer | null>;
    getdel: (key: string) => RedisResult<string | null>;
    getdelBuffer: (key: string) => BufferResult<Buffer | null>;
    getex: (
      key: string,
      expireMode: "EX" | "PX" | "EXAT" | "PXAT" | "PERSIST",
      value?: number
    ) => RedisResult<string | null>;
    getexBuffer: (
      key: string,
      expireMode: "EX" | "PX" | "EXAT" | "PXAT" | "PERSIST",
      value?: number
    ) => BufferResult<Buffer | null>;
    setrange: (key: string, offset: number, value: string) => RedisResult<number>;
    strlen: (key: string) => RedisResult<number>;
    substr: (key: string, start: number, end: number) => RedisResult<string>;
    append: (key: string, value: string) => RedisResult<number>;
    mget: (...keys: string[]) => RedisResult<(string | null)[]>;
    mgetBuffer: (...keys: string[]) => RedisResult<(Buffer | null)[]>;
    mset: (...keyValues: (string | number | Buffer)[]) => RedisResult<"OK">;
    msetnx: (...keyValues: (string | number | Buffer)[]) => RedisResult<number>;

    // Key operations
    del: (...keys: string[]) => RedisResult<number>;
    unlink: (...keys: string[]) => RedisResult<number>;
    exists: (...keys: string[]) => RedisResult<number>;
    keys: (pattern: string) => RedisResult<string[]>;
    keysBuffer: (pattern: string) => RedisResult<Buffer[]>;
    scan: (cursor: string, ...args: (string | number)[]) => RedisResult<[string, string[]]>;
    scanBuffer: (cursor: string, ...args: (string | number)[]) => RedisResult<[string, Buffer[]]>;
    randomkey: () => RedisResult<string | null>;
    randomkeyBuffer: () => BufferResult<Buffer | null>;
    rename: (key: string, newKey: string) => RedisResult<"OK">;
    renamenx: (key: string, newKey: string) => RedisResult<number>;
    expire: (key: string, seconds: number) => RedisResult<number>;
    pexpire: (key: string, milliseconds: number) => RedisResult<number>;
    expireat: (key: string, timestamp: number) => RedisResult<number>;
    pexpireat: (key: string, millisecondsTimestamp: number) => RedisResult<number>;
    persist: (key: string) => RedisResult<number>;
    ttl: (key: string) => RedisResult<number>;
    pttl: (key: string) => RedisResult<number>;
    expiretime: (key: string) => RedisResult<number>;
    pexpiretime: (key: string) => RedisResult<number>;
    type: (key: string) => RedisResult<string>;
    dump: (key: string) => BufferResult<Buffer>;
    restore: (
      key: string,
      ttl: number,
      serializedValue: string | Buffer,
      ...args: (string | number)[]
    ) => RedisResult<"OK">;
    move: (key: string, db: number) => RedisResult<number>;
    copy: (
      source: string,
      destination: string,
      ...args: (string | number)[]
    ) => RedisResult<number>;
    touch: (...keys: string[]) => RedisResult<number>;

    // Hash operations
    hget: (key: string, field: string) => RedisResult<string | null>;
    hgetBuffer: (key: string, field: string) => BufferResult<Buffer | null>;
    hset: (key: string, ...args: (string | number | Buffer)[]) => RedisResult<number>;
    hsetnx: (key: string, field: string, value: string | number | Buffer) => RedisResult<number>;
    hgetall: (key: string) => RedisResult<Record<string, string>>;
    hgetallBuffer: (key: string) => RedisResult<Record<string, Buffer>>;
    hmset: (key: string, ...args: (string | number | Buffer)[]) => RedisResult<"OK">;
    hmget: (key: string, ...fields: string[]) => RedisResult<(string | null)[]>;
    hmgetBuffer: (key: string, ...fields: string[]) => RedisResult<(Buffer | null)[]>;
    hincrby: (key: string, field: string, increment: number) => RedisResult<number>;
    hincrbyfloat: (key: string, field: string, increment: number) => RedisResult<string>;
    hincrbyfloatBuffer: (key: string, field: string, increment: number) => BufferResult<Buffer>;
    hexists: (key: string, field: string) => RedisResult<number>;
    hdel: (key: string, ...fields: string[]) => RedisResult<number>;
    hlen: (key: string) => RedisResult<number>;
    hkeys: (key: string) => RedisResult<string[]>;
    hkeysBuffer: (key: string) => RedisResult<Buffer[]>;
    hvals: (key: string) => RedisResult<string[]>;
    hvalsBuffer: (key: string) => RedisResult<Buffer[]>;
    hstrlen: (key: string, field: string) => RedisResult<number>;
    hscan: (
      key: string,
      cursor: string,
      ...args: (string | number)[]
    ) => RedisResult<[string, string[]]>;
    hscanBuffer: (
      key: string,
      cursor: string,
      ...args: (string | number)[]
    ) => RedisResult<[string, Buffer[]]>;
    hrandfield: (
      key: string,
      ...args: (string | number)[]
    ) => RedisResult<string | string[] | Record<string, string> | null>;
    hrandfieldBuffer: (
      key: string,
      ...args: (string | number)[]
    ) => RedisResult<Buffer | Buffer[] | Record<string, Buffer> | null>;
    hexpire: (key: string, seconds: number, ...fields: string[]) => RedisResult<number>;
    hpexpire: (key: string, milliseconds: number, ...fields: string[]) => RedisResult<number>;

    // List operations
    lpush: (key: string, ...values: (string | number | Buffer)[]) => RedisResult<number>;
    rpush: (key: string, ...values: (string | number | Buffer)[]) => RedisResult<number>;
    lpushx: (key: string, ...values: (string | number | Buffer)[]) => RedisResult<number>;
    rpushx: (key: string, ...values: (string | number | Buffer)[]) => RedisResult<number>;
    lpop: (key: string, count?: number) => RedisResult<string | string[] | null>;
    lpopBuffer: (key: string, count?: number) => RedisResult<Buffer | Buffer[] | null>;
    rpop: (key: string, count?: number) => RedisResult<string | string[] | null>;
    rpopBuffer: (key: string, count?: number) => RedisResult<Buffer | Buffer[] | null>;
    rpoplpush: (source: string, destination: string) => RedisResult<string | null>;
    rpoplpushBuffer: (source: string, destination: string) => BufferResult<Buffer | null>;
    llen: (key: string) => RedisResult<number>;
    lindex: (key: string, index: number) => RedisResult<string | null>;
    lindexBuffer: (key: string, index: number) => BufferResult<Buffer | null>;
    linsert: (
      key: string,
      position: "BEFORE" | "AFTER",
      pivot: string,
      value: string | number | Buffer
    ) => RedisResult<number>;
    lrange: (key: string, start: number, stop: number) => RedisResult<string[]>;
    lrangeBuffer: (key: string, start: number, stop: number) => RedisResult<Buffer[]>;
    ltrim: (key: string, start: number, stop: number) => RedisResult<"OK">;
    lrem: (key: string, count: number, value: string | number | Buffer) => RedisResult<number>;
    lset: (key: string, index: number, value: string | number | Buffer) => RedisResult<"OK">;
    lmove: (
      source: string,
      destination: string,
      from: "LEFT" | "RIGHT",
      to: "LEFT" | "RIGHT"
    ) => RedisResult<string | null>;
    lmoveBuffer: (
      source: string,
      destination: string,
      from: "LEFT" | "RIGHT",
      to: "LEFT" | "RIGHT"
    ) => BufferResult<Buffer | null>;
    blmove: (
      source: string,
      destination: string,
      from: "LEFT" | "RIGHT",
      to: "LEFT" | "RIGHT",
      timeout: number
    ) => RedisResult<string | null>;
    blmoveBuffer: (
      source: string,
      destination: string,
      from: "LEFT" | "RIGHT",
      to: "LEFT" | "RIGHT",
      timeout: number
    ) => BufferResult<Buffer | null>;
    lpos: (
      key: string,
      element: string | number | Buffer,
      ...args: (string | number)[]
    ) => RedisResult<number | number[] | null>;
    lmpop: (...args: (string | number)[]) => RedisResult<[string, string[]] | null>;
    lmpopBuffer: (...args: (string | number)[]) => RedisResult<[string, Buffer[]] | null>;
    blmpop: (...args: (string | number)[]) => RedisResult<[string, string[]] | null>;
    blmpopBuffer: (...args: (string | number)[]) => RedisResult<[string, Buffer[]] | null>;
    blpop: (...args: (string | number)[]) => RedisResult<[string, string] | null>;
    blpopBuffer: (...args: (string | number)[]) => RedisResult<[string, Buffer] | null>;
    brpop: (...args: (string | number)[]) => RedisResult<[string, string] | null>;
    brpopBuffer: (...args: (string | number)[]) => RedisResult<[string, Buffer] | null>;
    brpoplpush: (
      source: string,
      destination: string,
      timeout: number
    ) => RedisResult<string | null>;
    brpoplpushBuffer: (
      source: string,
      destination: string,
      timeout: number
    ) => BufferResult<Buffer | null>;

    // Set operations
    sadd: (key: string, ...members: (string | number | Buffer)[]) => RedisResult<number>;
    srem: (key: string, ...members: (string | number | Buffer)[]) => RedisResult<number>;
    smembers: (key: string) => RedisResult<string[]>;
    smembersBuffer: (key: string) => RedisResult<Buffer[]>;
    sismember: (key: string, member: string | number | Buffer) => RedisResult<number>;
    smismember: (key: string, ...members: (string | number | Buffer)[]) => RedisResult<number[]>;
    scard: (key: string) => RedisResult<number>;
    spop: (key: string, count?: number) => RedisResult<string | string[] | null>;
    spopBuffer: (key: string, count?: number) => RedisResult<Buffer | Buffer[] | null>;
    srandmember: (key: string, count?: number) => RedisResult<string | string[] | null>;
    srandmemberBuffer: (key: string, count?: number) => RedisResult<Buffer | Buffer[] | null>;
    smove: (
      source: string,
      destination: string,
      member: string | number | Buffer
    ) => RedisResult<number>;
    sinter: (...keys: string[]) => RedisResult<string[]>;
    sinterBuffer: (...keys: string[]) => RedisResult<Buffer[]>;
    sinterstore: (destination: string, ...keys: string[]) => RedisResult<number>;
    sintercard: (...keys: string[]) => RedisResult<number>;
    sunion: (...keys: string[]) => RedisResult<string[]>;
    sunionBuffer: (...keys: string[]) => RedisResult<Buffer[]>;
    sunionstore: (destination: string, ...keys: string[]) => RedisResult<number>;
    sdiff: (...keys: string[]) => RedisResult<string[]>;
    sdiffBuffer: (...keys: string[]) => RedisResult<Buffer[]>;
    sdiffstore: (destination: string, ...keys: string[]) => RedisResult<number>;
    sscan: (
      key: string,
      cursor: string,
      ...args: (string | number)[]
    ) => RedisResult<[string, string[]]>;
    sscanBuffer: (
      key: string,
      cursor: string,
      ...args: (string | number)[]
    ) => RedisResult<[string, Buffer[]]>;

    // Sorted Set operations
    zadd: (key: string, ...args: (string | number | Buffer)[]) => RedisResult<number>;
    zaddBuffer: (key: string, ...args: (string | number | Buffer)[]) => RedisResult<number>;
    zrem: (key: string, ...members: (string | number | Buffer)[]) => RedisResult<number>;
    zcard: (key: string) => RedisResult<number>;
    zcount: (key: string, min: string | number, max: string | number) => RedisResult<number>;
    zincrby: (
      key: string,
      increment: number,
      member: string | number | Buffer
    ) => RedisResult<string>;
    zincrbyBuffer: (
      key: string,
      increment: number,
      member: string | number | Buffer
    ) => BufferResult<Buffer>;
    zscore: (key: string, member: string | number | Buffer) => RedisResult<string | null>;
    zscoreBuffer: (key: string, member: string | number | Buffer) => BufferResult<Buffer | null>;
    zmscore: (
      key: string,
      ...members: (string | number | Buffer)[]
    ) => RedisResult<(string | null)[]>;
    zmscoreBuffer: (
      key: string,
      ...members: (string | number | Buffer)[]
    ) => RedisResult<(Buffer | null)[]>;
    zrank: (key: string, member: string | number | Buffer) => RedisResult<number | null>;
    zrevrank: (key: string, member: string | number | Buffer) => RedisResult<number | null>;
    zrange: (
      key: string,
      start: number,
      stop: number,
      ...args: (string | number)[]
    ) => RedisResult<string[]>;
    zrangeBuffer: (
      key: string,
      start: number,
      stop: number,
      ...args: (string | number)[]
    ) => RedisResult<Buffer[]>;
    zrevrange: (
      key: string,
      start: number,
      stop: number,
      ...args: (string | number)[]
    ) => RedisResult<string[]>;
    zrevrangeBuffer: (
      key: string,
      start: number,
      stop: number,
      ...args: (string | number)[]
    ) => RedisResult<Buffer[]>;
    zrangebyscore: (
      key: string,
      min: string | number,
      max: string | number,
      ...args: (string | number)[]
    ) => RedisResult<string[]>;
    zrangebyscoreBuffer: (
      key: string,
      min: string | number,
      max: string | number,
      ...args: (string | number)[]
    ) => RedisResult<Buffer[]>;
    zrevrangebyscore: (
      key: string,
      max: string | number,
      min: string | number,
      ...args: (string | number)[]
    ) => RedisResult<string[]>;
    zrevrangebyscoreBuffer: (
      key: string,
      max: string | number,
      min: string | number,
      ...args: (string | number)[]
    ) => RedisResult<Buffer[]>;
    zrangebylex: (
      key: string,
      min: string,
      max: string,
      ...args: (string | number)[]
    ) => RedisResult<string[]>;
    zrangebylexBuffer: (
      key: string,
      min: string,
      max: string,
      ...args: (string | number)[]
    ) => RedisResult<Buffer[]>;
    zrevrangebylex: (
      key: string,
      max: string,
      min: string,
      ...args: (string | number)[]
    ) => RedisResult<string[]>;
    zrevrangebylexBuffer: (
      key: string,
      max: string,
      min: string,
      ...args: (string | number)[]
    ) => RedisResult<Buffer[]>;
    zremrangebyrank: (key: string, start: number, stop: number) => RedisResult<number>;
    zremrangebyscore: (
      key: string,
      min: string | number,
      max: string | number
    ) => RedisResult<number>;
    zremrangebylex: (key: string, min: string, max: string) => RedisResult<number>;
    zlexcount: (key: string, min: string, max: string) => RedisResult<number>;
    zunionstore: (
      destination: string,
      numKeys: number,
      ...args: (string | number)[]
    ) => RedisResult<number>;
    zinterstore: (
      destination: string,
      numKeys: number,
      ...args: (string | number)[]
    ) => RedisResult<number>;
    zdiffstore: (destination: string, numKeys: number, ...keys: string[]) => RedisResult<number>;
    zunion: (numKeys: number, ...args: (string | number)[]) => RedisResult<string[]>;
    zunionBuffer: (numKeys: number, ...args: (string | number)[]) => RedisResult<Buffer[]>;
    zinter: (numKeys: number, ...args: (string | number)[]) => RedisResult<string[]>;
    zinterBuffer: (numKeys: number, ...args: (string | number)[]) => RedisResult<Buffer[]>;
    zdiff: (numKeys: number, ...keys: string[]) => RedisResult<string[]>;
    zdiffBuffer: (numKeys: number, ...keys: string[]) => RedisResult<Buffer[]>;
    zrangestore: (
      destination: string,
      source: string,
      min: string | number,
      max: string | number,
      ...args: (string | number)[]
    ) => RedisResult<number>;
    zscan: (
      key: string,
      cursor: string,
      ...args: (string | number)[]
    ) => RedisResult<[string, string[]]>;
    zscanBuffer: (
      key: string,
      cursor: string,
      ...args: (string | number)[]
    ) => RedisResult<[string, Buffer[]]>;
    zpopmax: (key: string, count?: number) => RedisResult<Array<[string, string]> | null>;
    zpopmaxBuffer: (key: string, count?: number) => RedisResult<Array<[string, Buffer]> | null>;
    zpopmin: (key: string, count?: number) => RedisResult<Array<[string, string]> | null>;
    zpopminBuffer: (key: string, count?: number) => RedisResult<Array<[string, Buffer]> | null>;
    bzpopmax: (key: string, timeout: number) => RedisResult<[string, string, string] | null>;
    bzpopmaxBuffer: (key: string, timeout: number) => RedisResult<[string, string, Buffer] | null>;
    bzpopmin: (key: string, timeout: number) => RedisResult<[string, string, string] | null>;
    bzpopminBuffer: (key: string, timeout: number) => RedisResult<[string, string, Buffer] | null>;
    zmpop: (...args: (string | number)[]) => RedisResult<[string, Array<[string, string]>] | null>;
    zmpopBuffer: (
      ...args: (string | number)[]
    ) => RedisResult<[string, Array<[string, Buffer]>] | null>;
    bzmpop: (...args: (string | number)[]) => RedisResult<[string, Array<[string, string]>] | null>;
    bzmpopBuffer: (
      ...args: (string | number)[]
    ) => RedisResult<[string, Array<[string, Buffer]>] | null>;
    zrandmember: (
      key: string,
      ...args: (string | number)[]
    ) => RedisResult<string | string[] | Array<[string, string]> | null>;
    zrandmemberBuffer: (
      key: string,
      ...args: (string | number)[]
    ) => RedisResult<Buffer | Buffer[] | Array<[string, Buffer]> | null>;
    zintercard: (numKeys: number, ...keys: string[]) => RedisResult<number>;

    // HyperLogLog operations
    pfadd: (key: string, ...elements: (string | number | Buffer)[]) => RedisResult<number>;
    pfcount: (...keys: string[]) => RedisResult<number>;
    pfmerge: (destination: string, ...sourceKeys: string[]) => RedisResult<"OK">;
    pfselftest: () => RedisResult<number>;
    pfdebug: (subcommand: string, key: string) => RedisResult<unknown>;

    // Bit operations
    bitcount: (key: string, ...args: (string | number)[]) => RedisResult<number>;
    bitop: (
      operation: "AND" | "OR" | "XOR" | "NOT",
      destKey: string,
      ...keys: string[]
    ) => RedisResult<number>;
    bitpos: (key: string, bit: number, ...args: (string | number)[]) => RedisResult<number>;
    bitfield: (key: string, ...args: (string | number)[]) => RedisResult<number[]>;
    bitfield_ro: (key: string, ...args: (string | number)[]) => RedisResult<number[]>;

    // Stream operations
    xadd: (key: string, id: string, ...args: (string | number | Buffer)[]) => RedisResult<string>;
    xaddBuffer: (
      key: string,
      id: string,
      ...args: (string | number | Buffer)[]
    ) => RedisResult<string>;
    xtrim: (
      key: string,
      strategy: "MAXLEN" | "MINID",
      ...args: (string | number)[]
    ) => RedisResult<number>;
    xdel: (key: string, ...ids: string[]) => RedisResult<number>;
    xlen: (key: string) => RedisResult<number>;
    xrange: (
      key: string,
      start: string,
      end: string,
      count?: number
    ) => RedisResult<Array<[string, string[]]>>;
    xrangeBuffer: (
      key: string,
      start: string,
      end: string,
      count?: number
    ) => RedisResult<Array<[string, Buffer[]]>>;
    xrevrange: (
      key: string,
      end: string,
      start: string,
      count?: number
    ) => RedisResult<Array<[string, string[]]>>;
    xrevrangeBuffer: (
      key: string,
      end: string,
      start: string,
      count?: number
    ) => RedisResult<Array<[string, Buffer[]]>>;
    xread: (
      ...args: (string | number)[]
    ) => RedisResult<Array<[string, Array<[string, string[]]>]> | null>;
    xreadBuffer: (
      ...args: (string | number)[]
    ) => RedisResult<Array<[string, Array<[string, Buffer[]]>]> | null>;
    xreadgroup: (
      ...args: (string | number)[]
    ) => RedisResult<Array<[string, Array<[string, string[]]>]> | null>;
    xreadgroupBuffer: (
      ...args: (string | number)[]
    ) => RedisResult<Array<[string, Array<[string, Buffer[]]>]> | null>;
    xack: (key: string, group: string, ...ids: string[]) => RedisResult<number>;
    xgroup: (...args: (string | number | Buffer)[]) => RedisResult<unknown>;
    xinfo: (...args: (string | number)[]) => RedisResult<unknown>;
    xpending: (key: string, group: string, ...args: (string | number)[]) => RedisResult<unknown>;
    xclaim: (
      key: string,
      group: string,
      consumer: string,
      minIdleTime: number,
      id: string,
      ...args: (string | number)[]
    ) => RedisResult<Array<[string, string[]]>>;
    xclaimBuffer: (
      key: string,
      group: string,
      consumer: string,
      minIdleTime: number,
      id: string,
      ...args: (string | number)[]
    ) => RedisResult<Array<[string, Buffer[]]>>;
    xautoclaim: (
      key: string,
      group: string,
      consumer: string,
      minIdleTime: number,
      start: string,
      ...args: (string | number)[]
    ) => RedisResult<[string, Array<[string, string[]]>, Array<[string, string[]]>]>;
    xautoclaimBuffer: (
      key: string,
      group: string,
      consumer: string,
      minIdleTime: number,
      start: string,
      ...args: (string | number)[]
    ) => RedisResult<[string, Array<[string, Buffer[]]>, Array<[string, Buffer[]]>]>;
    xsetid: (key: string, lastId: string, ...args: (string | number)[]) => RedisResult<"OK">;
    xdelex: (key: string, ...args: (string | number)[]) => RedisResult<number>;

    // Geo operations
    geoadd: (key: string, ...args: (string | number)[]) => RedisResult<number>;
    geodist: (
      key: string,
      member1: string,
      member2: string,
      unit?: "m" | "km" | "mi" | "ft"
    ) => RedisResult<string | null>;
    geodistBuffer: (
      key: string,
      member1: string,
      member2: string,
      unit?: "m" | "km" | "mi" | "ft"
    ) => BufferResult<Buffer | null>;
    geohash: (key: string, ...members: string[]) => RedisResult<string[]>;
    geohashBuffer: (key: string, ...members: string[]) => RedisResult<Buffer[]>;
    geopos: (key: string, ...members: string[]) => RedisResult<Array<[number, number] | null>>;
    georadius: (
      key: string,
      longitude: number,
      latitude: number,
      radius: number,
      unit: "m" | "km" | "mi" | "ft",
      ...args: (string | number)[]
    ) => RedisResult<unknown>;
    georadius_ro: (
      key: string,
      longitude: number,
      latitude: number,
      radius: number,
      unit: "m" | "km" | "mi" | "ft",
      ...args: (string | number)[]
    ) => RedisResult<unknown>;
    georadiusbymember: (
      key: string,
      member: string,
      radius: number,
      unit: "m" | "km" | "mi" | "ft",
      ...args: (string | number)[]
    ) => RedisResult<unknown>;
    georadiusbymember_ro: (
      key: string,
      member: string,
      radius: number,
      unit: "m" | "km" | "mi" | "ft",
      ...args: (string | number)[]
    ) => RedisResult<unknown>;
    geosearch: (key: string, ...args: (string | number)[]) => RedisResult<unknown>;
    geosearchstore: (
      destination: string,
      source: string,
      ...args: (string | number)[]
    ) => RedisResult<number>;

    // Pub/Sub operations
    publish: (channel: string, message: string | number | Buffer) => RedisResult<number>;
    subscribe: (...channels: string[]) => RedisResult<unknown>;
    unsubscribe: (...channels: string[]) => RedisResult<unknown>;
    psubscribe: (...patterns: string[]) => RedisResult<unknown>;
    punsubscribe: (...patterns: string[]) => RedisResult<unknown>;
    pubsub: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    spublish: (channel: string, message: string | number | Buffer) => RedisResult<number>;
    ssubscribe: (...channels: string[]) => RedisResult<unknown>;
    sunsubscribe: (...channels: string[]) => RedisResult<unknown>;

    // Transaction operations
    multi: () => RedisResult<unknown>;
    exec: () => RedisResult<unknown>;
    discard: () => RedisResult<"OK">;
    watch: (...keys: string[]) => RedisResult<"OK">;
    unwatch: () => RedisResult<"OK">;

    // Scripting operations
    eval: (
      script: string,
      numKeys: number,
      ...args: (string | number | Buffer)[]
    ) => RedisResult<unknown>;
    eval_ro: (
      script: string,
      numKeys: number,
      ...args: (string | number | Buffer)[]
    ) => RedisResult<unknown>;
    evalsha: (
      sha1: string,
      numKeys: number,
      ...args: (string | number | Buffer)[]
    ) => RedisResult<unknown>;
    evalsha_ro: (
      sha1: string,
      numKeys: number,
      ...args: (string | number | Buffer)[]
    ) => RedisResult<unknown>;
    script: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    fcall: (
      functionName: string,
      numKeys: number,
      ...args: (string | number | Buffer)[]
    ) => RedisResult<unknown>;
    fcall_ro: (
      functionName: string,
      numKeys: number,
      ...args: (string | number | Buffer)[]
    ) => RedisResult<unknown>;
    function: (...args: (string | number | Buffer)[]) => RedisResult<unknown>;
    functionBuffer: (...args: (string | number | Buffer)[]) => RedisResult<unknown>;

    // Server operations
    ping: (message?: string) => RedisResult<string>;
    pingBuffer: (message?: string) => BufferResult<Buffer>;
    echo: (message: string) => RedisResult<string>;
    echoBuffer: (message: string) => BufferResult<Buffer>;
    quit: () => RedisResult<"OK">;
    select: (index: number) => RedisResult<"OK">;
    swapdb: (index1: number, index2: number) => RedisResult<"OK">;
    flushdb: (...args: (string | number)[]) => RedisResult<"OK">;
    flushall: (...args: (string | number)[]) => RedisResult<"OK">;
    dbsize: () => RedisResult<number>;
    info: (section?: string) => RedisResult<string>;
    config: (operation: string, ...args: (string | number)[]) => RedisResult<unknown>;
    client: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    clientBuffer: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    shutdown: (...args: (string | number)[]) => RedisResult<"OK">;
    time: () => RedisResult<[string, string]>;
    lastsave: () => RedisResult<number>;
    save: () => RedisResult<"OK">;
    bgsave: (...args: (string | number)[]) => RedisResult<string>;
    bgrewriteaof: () => RedisResult<"OK">;
    bgrewriteaofBuffer: () => RedisResult<"OK">;
    monitor: () => RedisResult<unknown>;
    role: () => RedisResult<unknown>;
    memory: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    object: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    migrate: (...args: (string | number)[]) => RedisResult<"OK">;
    sync: () => RedisResult<unknown>;
    psync: (replicationId: string, offset: number) => RedisResult<unknown>;
    replconf: (...args: (string | number)[]) => RedisResult<"OK">;
    replicaof: (host: string, port: number) => RedisResult<"OK">;
    slaveof: (host: string, port: number) => RedisResult<"OK">;
    slowlog: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    latency: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    lolwut: (...args: (string | number)[]) => RedisResult<string>;
    debug: (subcommand: string, ...args: (string | number)[]) => RedisResult<unknown>;
    command: () => RedisResult<unknown>;
    acl: (...args: (string | number)[]) => RedisResult<unknown>;
    aclBuffer: (...args: (string | number)[]) => RedisResult<unknown>;
    hello: (...args: (string | number)[]) => RedisResult<unknown>;
    asking: () => RedisResult<"OK">;
    readonly: () => RedisResult<"OK">;
    readwrite: () => RedisResult<"OK">;
    failover: (...args: (string | number)[]) => RedisResult<"OK">;
    reset: () => RedisResult<"OK">;
    restore_asking: (
      key: string,
      ttl: number,
      serializedValue: string | Buffer
    ) => RedisResult<"OK">;
    lcs: (key1: string, key2: string, ...args: (string | number)[]) => RedisResult<unknown>;

    // Connection operations
    connect: () => RedisResult<void>;
    disconnect: () => RedisResult<void>;
    end: (flush?: boolean) => RedisResult<"OK">;

    // Pipeline and other operations
    pipeline: () => RedisResult<unknown>;
    duplicate: () => RedisResult<RedisType>;

    // Subscriber operations
    createSubscriber: () => RedisResult<RedisType>;
  }
>() {}

export const RedisLayer = Layer.effect(
  RedisService,
  Effect.gen(function* () {
    const resource = yield* ResourceService;
    const backendRedis = yield* resource.get("BackendRedis");

    const redisOptions: ClusterOptions = {
      dnsLookup: (address, callback) => callback(null, address),
      redisOptions: {
        password: backendRedis.password,
        username: backendRedis.username,
        tls: {},
        showFriendlyErrorStack: true,
      },
    };

    const clusterNodes: ClusterNode[] = [
      {
        host: backendRedis.host,
        port: backendRedis.port,
      },
    ];

    const client = yield* Effect.sync(() =>
      dev
        ? new Redis(`redis://${backendRedis.host}:${backendRedis.port}`)
        : new Redis.Cluster(clusterNodes, redisOptions)
    );

    // Helper to create method wrappers
    const createMethod = <T = unknown>(methodName: string) => {
      return (...args: any[]) =>
        Effect.tryPromise({
          try: async () => {
            const fn = (client as any)[methodName] as (...args: any[]) => Promise<T>;
            if (typeof fn !== "function") {
              throw new Error(`Method ${methodName} is not a function`);
            }
            return await fn(...args);
          },
          catch: (error) => {
            if (error instanceof Error) {
              return new RedisError({
                originalError: error,
                message: error.message || `Redis operation failed: ${methodName}`,
              });
            }
            return new RedisError({
              originalError: new Error(String(error)),
              message: `Redis operation failed: ${methodName}`,
            });
          },
        });
    };

    return {
      // String operations
      get: createMethod<string>("get"),
      getBuffer: createMethod<Buffer>("getBuffer"),
      set: createMethod<"OK">("set"),
      setex: createMethod<"OK">("setex"),
      psetex: createMethod<"OK">("psetex"),
      setnx: createMethod<number>("setnx"),
      setbit: createMethod<number>("setbit"),
      getbit: createMethod<number>("getbit"),
      getrange: createMethod<string>("getrange"),
      getrangeBuffer: createMethod<Buffer>("getrangeBuffer"),
      getset: createMethod<string | null>("getset"),
      getsetBuffer: createMethod<Buffer | null>("getsetBuffer"),
      getdel: createMethod<string | null>("getdel"),
      getdelBuffer: createMethod<Buffer | null>("getdelBuffer"),
      getex: createMethod<string | null>("getex"),
      getexBuffer: createMethod<Buffer | null>("getexBuffer"),
      setrange: createMethod<number>("setrange"),
      strlen: createMethod<number>("strlen"),
      substr: createMethod<string>("substr"),
      append: createMethod<number>("append"),
      mget: createMethod<(string | null)[]>("mget"),
      mgetBuffer: createMethod<(Buffer | null)[]>("mgetBuffer"),
      mset: createMethod<"OK">("mset"),
      msetnx: createMethod<number>("msetnx"),

      // Key operations
      del: createMethod<number>("del"),
      unlink: createMethod<number>("unlink"),
      exists: createMethod<number>("exists"),
      keys: createMethod<string[]>("keys"),
      keysBuffer: createMethod<Buffer[]>("keysBuffer"),
      scan: createMethod<[string, string[]]>("scan"),
      scanBuffer: createMethod<[string, Buffer[]]>("scanBuffer"),
      randomkey: createMethod<string | null>("randomkey"),
      randomkeyBuffer: createMethod<Buffer | null>("randomkeyBuffer"),
      rename: createMethod<"OK">("rename"),
      renamenx: createMethod<number>("renamenx"),
      expire: createMethod<number>("expire"),
      pexpire: createMethod<number>("pexpire"),
      expireat: createMethod<number>("expireat"),
      pexpireat: createMethod<number>("pexpireat"),
      persist: createMethod<number>("persist"),
      ttl: createMethod<number>("ttl"),
      pttl: createMethod<number>("pttl"),
      expiretime: createMethod<number>("expiretime"),
      pexpiretime: createMethod<number>("pexpiretime"),
      type: createMethod<string>("type"),
      dump: createMethod<Buffer>("dump"),
      restore: createMethod<"OK">("restore"),
      move: createMethod<number>("move"),
      copy: createMethod<number>("copy"),
      touch: createMethod<number>("touch"),

      // Hash operations
      hget: createMethod<string | null>("hget"),
      hgetBuffer: createMethod<Buffer | null>("hgetBuffer"),
      hset: createMethod<number>("hset"),
      hsetnx: createMethod<number>("hsetnx"),
      hgetall: createMethod<Record<string, string>>("hgetall"),
      hgetallBuffer: createMethod<Record<string, Buffer>>("hgetallBuffer"),
      hmset: createMethod<"OK">("hmset"),
      hmget: createMethod<(string | null)[]>("hmget"),
      hmgetBuffer: createMethod<(Buffer | null)[]>("hmgetBuffer"),
      hincrby: createMethod<number>("hincrby"),
      hincrbyfloat: createMethod<string>("hincrbyfloat"),
      hincrbyfloatBuffer: createMethod<Buffer>("hincrbyfloatBuffer"),
      hexists: createMethod<number>("hexists"),
      hdel: createMethod<number>("hdel"),
      hlen: createMethod<number>("hlen"),
      hkeys: createMethod<string[]>("hkeys"),
      hkeysBuffer: createMethod<Buffer[]>("hkeysBuffer"),
      hvals: createMethod<string[]>("hvals"),
      hvalsBuffer: createMethod<Buffer[]>("hvalsBuffer"),
      hstrlen: createMethod<number>("hstrlen"),
      hscan: createMethod<[string, string[]]>("hscan"),
      hscanBuffer: createMethod<[string, Buffer[]]>("hscanBuffer"),
      hrandfield: createMethod<string | string[] | Record<string, string> | null>("hrandfield"),
      hrandfieldBuffer: createMethod<Buffer | Buffer[] | Record<string, Buffer> | null>(
        "hrandfieldBuffer"
      ),
      hexpire: createMethod<number>("hexpire"),
      hpexpire: createMethod<number>("hpexpire"),

      // List operations
      lpush: createMethod<number>("lpush"),
      rpush: createMethod<number>("rpush"),
      lpushx: createMethod<number>("lpushx"),
      rpushx: createMethod<number>("rpushx"),
      lpop: createMethod<string | string[] | null>("lpop"),
      lpopBuffer: createMethod<Buffer | Buffer[] | null>("lpopBuffer"),
      rpop: createMethod<string | string[] | null>("rpop"),
      rpopBuffer: createMethod<Buffer | Buffer[] | null>("rpopBuffer"),
      rpoplpush: createMethod<string | null>("rpoplpush"),
      rpoplpushBuffer: createMethod<Buffer | null>("rpoplpushBuffer"),
      llen: createMethod<number>("llen"),
      lindex: createMethod<string | null>("lindex"),
      lindexBuffer: createMethod<Buffer | null>("lindexBuffer"),
      linsert: createMethod<number>("linsert"),
      lrange: createMethod<string[]>("lrange"),
      lrangeBuffer: createMethod<Buffer[]>("lrangeBuffer"),
      ltrim: createMethod<"OK">("ltrim"),
      lrem: createMethod<number>("lrem"),
      lset: createMethod<"OK">("lset"),
      lmove: createMethod<string | null>("lmove"),
      lmoveBuffer: createMethod<Buffer | null>("lmoveBuffer"),
      blmove: createMethod<string | null>("blmove"),
      blmoveBuffer: createMethod<Buffer | null>("blmoveBuffer"),
      lpos: createMethod<number | number[] | null>("lpos"),
      lmpop: createMethod<[string, string[]] | null>("lmpop"),
      lmpopBuffer: createMethod<[string, Buffer[]] | null>("lmpopBuffer"),
      blmpop: createMethod<[string, string[]] | null>("blmpop"),
      blmpopBuffer: createMethod<[string, Buffer[]] | null>("blmpopBuffer"),
      blpop: createMethod<[string, string] | null>("blpop"),
      blpopBuffer: createMethod<[string, Buffer] | null>("blpopBuffer"),
      brpop: createMethod<[string, string] | null>("brpop"),
      brpopBuffer: createMethod<[string, Buffer] | null>("brpopBuffer"),
      brpoplpush: createMethod<string | null>("brpoplpush"),
      brpoplpushBuffer: createMethod<Buffer | null>("brpoplpushBuffer"),

      // Set operations
      sadd: createMethod<number>("sadd"),
      srem: createMethod<number>("srem"),
      smembers: createMethod<string[]>("smembers"),
      smembersBuffer: createMethod<Buffer[]>("smembersBuffer"),
      sismember: createMethod<number>("sismember"),
      smismember: createMethod<number[]>("smismember"),
      scard: createMethod<number>("scard"),
      spop: createMethod<string | string[] | null>("spop"),
      spopBuffer: createMethod<Buffer | Buffer[] | null>("spopBuffer"),
      srandmember: createMethod<string | string[] | null>("srandmember"),
      srandmemberBuffer: createMethod<Buffer | Buffer[] | null>("srandmemberBuffer"),
      smove: createMethod<number>("smove"),
      sinter: createMethod<string[]>("sinter"),
      sinterBuffer: createMethod<Buffer[]>("sinterBuffer"),
      sinterstore: createMethod<number>("sinterstore"),
      sintercard: createMethod<number>("sintercard"),
      sunion: createMethod<string[]>("sunion"),
      sunionBuffer: createMethod<Buffer[]>("sunionBuffer"),
      sunionstore: createMethod<number>("sunionstore"),
      sdiff: createMethod<string[]>("sdiff"),
      sdiffBuffer: createMethod<Buffer[]>("sdiffBuffer"),
      sdiffstore: createMethod<number>("sdiffstore"),
      sscan: createMethod<[string, string[]]>("sscan"),
      sscanBuffer: createMethod<[string, Buffer[]]>("sscanBuffer"),

      // Sorted Set operations
      zadd: createMethod<number>("zadd"),
      zaddBuffer: createMethod<number>("zaddBuffer"),
      zrem: createMethod<number>("zrem"),
      zcard: createMethod<number>("zcard"),
      zcount: createMethod<number>("zcount"),
      zincrby: createMethod<string>("zincrby"),
      zincrbyBuffer: createMethod<Buffer>("zincrbyBuffer"),
      zscore: createMethod<string | null>("zscore"),
      zscoreBuffer: createMethod<Buffer | null>("zscoreBuffer"),
      zmscore: createMethod<(string | null)[]>("zmscore"),
      zmscoreBuffer: createMethod<(Buffer | null)[]>("zmscoreBuffer"),
      zrank: createMethod<number | null>("zrank"),
      zrevrank: createMethod<number | null>("zrevrank"),
      zrange: createMethod<string[]>("zrange"),
      zrangeBuffer: createMethod<Buffer[]>("zrangeBuffer"),
      zrevrange: createMethod<string[]>("zrevrange"),
      zrevrangeBuffer: createMethod<Buffer[]>("zrevrangeBuffer"),
      zrangebyscore: createMethod<string[]>("zrangebyscore"),
      zrangebyscoreBuffer: createMethod<Buffer[]>("zrangebyscoreBuffer"),
      zrevrangebyscore: createMethod<string[]>("zrevrangebyscore"),
      zrevrangebyscoreBuffer: createMethod<Buffer[]>("zrevrangebyscoreBuffer"),
      zrangebylex: createMethod<string[]>("zrangebylex"),
      zrangebylexBuffer: createMethod<Buffer[]>("zrangebylexBuffer"),
      zrevrangebylex: createMethod<string[]>("zrevrangebylex"),
      zrevrangebylexBuffer: createMethod<Buffer[]>("zrevrangebylexBuffer"),
      zremrangebyrank: createMethod<number>("zremrangebyrank"),
      zremrangebyscore: createMethod<number>("zremrangebyscore"),
      zremrangebylex: createMethod<number>("zremrangebylex"),
      zlexcount: createMethod<number>("zlexcount"),
      zunionstore: createMethod<number>("zunionstore"),
      zinterstore: createMethod<number>("zinterstore"),
      zdiffstore: createMethod<number>("zdiffstore"),
      zunion: createMethod<string[]>("zunion"),
      zunionBuffer: createMethod<Buffer[]>("zunionBuffer"),
      zinter: createMethod<string[]>("zinter"),
      zinterBuffer: createMethod<Buffer[]>("zinterBuffer"),
      zdiff: createMethod<string[]>("zdiff"),
      zdiffBuffer: createMethod<Buffer[]>("zdiffBuffer"),
      zrangestore: createMethod<number>("zrangestore"),
      zscan: createMethod<[string, string[]]>("zscan"),
      zscanBuffer: createMethod<[string, Buffer[]]>("zscanBuffer"),
      zpopmax: createMethod<Array<[string, string]> | null>("zpopmax"),
      zpopmaxBuffer: createMethod<Array<[string, Buffer]> | null>("zpopmaxBuffer"),
      zpopmin: createMethod<Array<[string, string]> | null>("zpopmin"),
      zpopminBuffer: createMethod<Array<[string, Buffer]> | null>("zpopminBuffer"),
      bzpopmax: createMethod<[string, string, string] | null>("bzpopmax"),
      bzpopmaxBuffer: createMethod<[string, string, Buffer] | null>("bzpopmaxBuffer"),
      bzpopmin: createMethod<[string, string, string] | null>("bzpopmin"),
      bzpopminBuffer: createMethod<[string, string, Buffer] | null>("bzpopminBuffer"),
      zmpop: createMethod<[string, Array<[string, string]>] | null>("zmpop"),
      zmpopBuffer: createMethod<[string, Array<[string, Buffer]>] | null>("zmpopBuffer"),
      bzmpop: createMethod<[string, Array<[string, string]>] | null>("bzmpop"),
      bzmpopBuffer: createMethod<[string, Array<[string, Buffer]>] | null>("bzmpopBuffer"),
      zrandmember: createMethod<string | string[] | Array<[string, string]> | null>("zrandmember"),
      zrandmemberBuffer: createMethod<Buffer | Buffer[] | Array<[string, Buffer]> | null>(
        "zrandmemberBuffer"
      ),
      zintercard: createMethod<number>("zintercard"),

      // HyperLogLog operations
      pfadd: createMethod<number>("pfadd"),
      pfcount: createMethod<number>("pfcount"),
      pfmerge: createMethod<"OK">("pfmerge"),
      pfselftest: createMethod<number>("pfselftest"),
      pfdebug: createMethod<unknown>("pfdebug"),

      // Bit operations
      bitcount: createMethod<number>("bitcount"),
      bitop: createMethod<number>("bitop"),
      bitpos: createMethod<number>("bitpos"),
      bitfield: createMethod<number[]>("bitfield"),
      bitfield_ro: createMethod<number[]>("bitfield_ro"),

      // Stream operations
      xadd: createMethod<string>("xadd"),
      xaddBuffer: createMethod<string>("xaddBuffer"),
      xtrim: createMethod<number>("xtrim"),
      xdel: createMethod<number>("xdel"),
      xlen: createMethod<number>("xlen"),
      xrange: createMethod<Array<[string, string[]]>>("xrange"),
      xrangeBuffer: createMethod<Array<[string, Buffer[]]>>("xrangeBuffer"),
      xrevrange: createMethod<Array<[string, string[]]>>("xrevrange"),
      xrevrangeBuffer: createMethod<Array<[string, Buffer[]]>>("xrevrangeBuffer"),
      xread: createMethod<Array<[string, Array<[string, string[]]>]> | null>("xread"),
      xreadBuffer: createMethod<Array<[string, Array<[string, Buffer[]]>]> | null>("xreadBuffer"),
      xreadgroup: createMethod<Array<[string, Array<[string, string[]]>]> | null>("xreadgroup"),
      xreadgroupBuffer: createMethod<Array<[string, Array<[string, Buffer[]]>]> | null>(
        "xreadgroupBuffer"
      ),
      xack: createMethod<number>("xack"),
      xgroup: createMethod<unknown>("xgroup"),
      xinfo: createMethod<unknown>("xinfo"),
      xpending: createMethod<unknown>("xpending"),
      xclaim: createMethod<Array<[string, string[]]>>("xclaim"),
      xclaimBuffer: createMethod<Array<[string, Buffer[]]>>("xclaimBuffer"),
      xautoclaim:
        createMethod<[string, Array<[string, string[]]>, Array<[string, string[]]>]>("xautoclaim"),
      xautoclaimBuffer:
        createMethod<[string, Array<[string, Buffer[]]>, Array<[string, Buffer[]]>]>(
          "xautoclaimBuffer"
        ),
      xsetid: createMethod<"OK">("xsetid"),
      xdelex: createMethod<number>("xdelex"),

      // Geo operations
      geoadd: createMethod<number>("geoadd"),
      geodist: createMethod<string | null>("geodist"),
      geodistBuffer: createMethod<Buffer | null>("geodistBuffer"),
      geohash: createMethod<string[]>("geohash"),
      geohashBuffer: createMethod<Buffer[]>("geohashBuffer"),
      geopos: createMethod<Array<[number, number] | null>>("geopos"),
      georadius: createMethod<unknown>("georadius"),
      georadius_ro: createMethod<unknown>("georadius_ro"),
      georadiusbymember: createMethod<unknown>("georadiusbymember"),
      georadiusbymember_ro: createMethod<unknown>("georadiusbymember_ro"),
      geosearch: createMethod<unknown>("geosearch"),
      geosearchstore: createMethod<number>("geosearchstore"),

      // Pub/Sub operations
      publish: createMethod<number>("publish"),
      subscribe: createMethod<unknown>("subscribe"),
      unsubscribe: createMethod<unknown>("unsubscribe"),
      psubscribe: createMethod<unknown>("psubscribe"),
      punsubscribe: createMethod<unknown>("punsubscribe"),
      pubsub: createMethod<unknown>("pubsub"),
      spublish: createMethod<number>("spublish"),
      ssubscribe: createMethod<unknown>("ssubscribe"),
      sunsubscribe: createMethod<unknown>("sunsubscribe"),

      // Transaction operations
      multi: createMethod<unknown>("multi"),
      exec: createMethod<unknown>("exec"),
      discard: createMethod<"OK">("discard"),
      watch: createMethod<"OK">("watch"),
      unwatch: createMethod<"OK">("unwatch"),

      // Scripting operations
      eval: createMethod<unknown>("eval"),
      eval_ro: createMethod<unknown>("eval_ro"),
      evalsha: createMethod<unknown>("evalsha"),
      evalsha_ro: createMethod<unknown>("evalsha_ro"),
      script: createMethod<unknown>("script"),
      fcall: createMethod<unknown>("fcall"),
      fcall_ro: createMethod<unknown>("fcall_ro"),
      function: createMethod<unknown>("function"),
      functionBuffer: createMethod<unknown>("functionBuffer"),

      // Server operations
      ping: createMethod<string>("ping"),
      pingBuffer: createMethod<Buffer>("pingBuffer"),
      echo: createMethod<string>("echo"),
      echoBuffer: createMethod<Buffer>("echoBuffer"),
      quit: createMethod<"OK">("quit"),
      select: createMethod<"OK">("select"),
      swapdb: createMethod<"OK">("swapdb"),
      flushdb: createMethod<"OK">("flushdb"),
      flushall: createMethod<"OK">("flushall"),
      dbsize: createMethod<number>("dbsize"),
      info: createMethod<string>("info"),
      config: createMethod<unknown>("config"),
      client: createMethod<unknown>("client"),
      clientBuffer: createMethod<unknown>("clientBuffer"),
      shutdown: createMethod<"OK">("shutdown"),
      time: createMethod<[string, string]>("time"),
      lastsave: createMethod<number>("lastsave"),
      save: createMethod<"OK">("save"),
      bgsave: createMethod<string>("bgsave"),
      bgrewriteaof: createMethod<"OK">("bgrewriteaof"),
      bgrewriteaofBuffer: createMethod<"OK">("bgrewriteaofBuffer"),
      monitor: createMethod<unknown>("monitor"),
      role: createMethod<unknown>("role"),
      memory: createMethod<unknown>("memory"),
      object: createMethod<unknown>("object"),
      migrate: createMethod<"OK">("migrate"),
      sync: createMethod<unknown>("sync"),
      psync: createMethod<unknown>("psync"),
      replconf: createMethod<"OK">("replconf"),
      replicaof: createMethod<"OK">("replicaof"),
      slaveof: createMethod<"OK">("slaveof"),
      slowlog: createMethod<unknown>("slowlog"),
      latency: createMethod<unknown>("latency"),
      lolwut: createMethod<string>("lolwut"),
      debug: createMethod<unknown>("debug"),
      command: createMethod<unknown>("command"),
      acl: createMethod<unknown>("acl"),
      aclBuffer: createMethod<unknown>("aclBuffer"),
      hello: createMethod<unknown>("hello"),
      asking: createMethod<"OK">("asking"),
      readonly: createMethod<"OK">("readonly"),
      readwrite: createMethod<"OK">("readwrite"),
      failover: createMethod<"OK">("failover"),
      reset: createMethod<"OK">("reset"),
      restore_asking: createMethod<"OK">("restore_asking"),
      lcs: createMethod<unknown>("lcs"),

      // Connection operations
      connect: createMethod<void>("connect"),
      disconnect: createMethod<void>("disconnect"),
      end: createMethod<"OK">("end"),

      // Pipeline and other operations
      pipeline: createMethod<unknown>("pipeline"),
      duplicate: createMethod<RedisType>("duplicate"),

      // Subscriber operations
      createSubscriber: () =>
        Effect.tryPromise({
          try: async () => {
            const subscriber = dev
              ? new Redis(`redis://${backendRedis.host}:${backendRedis.port}`)
              : new Redis.Cluster(clusterNodes, redisOptions);
            return subscriber as RedisType;
          },
          catch: (error) => {
            if (error instanceof Error) {
              return new RedisError({
                originalError: error,
                message: error.message || "Failed to create Redis subscriber",
              });
            }
            return new RedisError({
              originalError: new Error(String(error)),
              message: "Failed to create Redis subscriber",
            });
          },
        }),
    };
  })
);

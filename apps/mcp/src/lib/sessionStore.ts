import type { RedisClient } from "bun";
import type { SessionMetadata, SessionStore } from "mcp-use/server";
import { log } from "@/log";

/**
 * Configuration for Redis session store
 */
export interface RedisSessionStoreConfig {
  /**
   * Redis client instance (node-redis or ioredis)
   * Must be already connected
   */
  client: RedisClient;

  /**
   * Key prefix for session storage (default: "mcp:session:")
   */
  prefix?: string;

  /**
   * Default TTL in seconds for sessions (default: 3600 = 1 hour)
   */
  defaultTTL?: number;

  /**
   * Whether to serialize/deserialize session data (default: true)
   */
  serialize?: boolean;
}

/**
 * Redis-backed session metadata storage
 *
 * Stores ONLY serializable metadata (client capabilities, log level, timestamps).
 * For managing active SSE streams, use RedisStreamManager.
 *
 * Suitable for:
 * - Production deployments requiring session persistence
 * - Distributed/clustered applications
 * - Load-balanced environments
 * - Horizontal scaling scenarios
 *
 * @example
 * ```typescript
 * import { MCPServer, RedisSessionStore, RedisStreamManager } from 'mcp-use/server';
 * import { createClient } from 'redis';
 *
 * // Create Redis clients (two needed for Pub/Sub)
 * const redis = createClient({ url: process.env.REDIS_URL });
 * const pubSubRedis = redis.duplicate();
 *
 * await redis.connect();
 * await pubSubRedis.connect();
 *
 * // Create stores
 * const sessionStore = new RedisSessionStore({ client: redis });
 * const streamManager = new RedisStreamManager({
 *   client: redis,
 *   pubSubClient: pubSubRedis
 * });
 *
 * // Use with MCP server
 * const server = new MCPServer({
 *   name: 'my-server',
 *   version: '1.0.0',
 *   sessionStore,
 *   streamManager
 * });
 * ```
 */

export class RedisSessionStore implements SessionStore {
  private client: RedisClient;
  private prefix: string;
  private defaultTTL: number;

  constructor(config: RedisSessionStoreConfig) {
    this.client = config.client;
    this.prefix = config.prefix ?? "mcp:session:";
    this.defaultTTL = config.defaultTTL ?? 3600; // 1 hour default
  }

  /**
   * Get full Redis key for a session ID
   */
  private getKey(sessionId: string): string {
    return `${this.prefix}${sessionId}`;
  }

  /**
   * Retrieve session metadata by ID
   */
  async get(sessionId: string): Promise<SessionMetadata | null> {
    try {
      const key = this.getKey(sessionId);
      const data = await this.client.get(key);

      if (!data) {
        return null;
      }

      return JSON.parse(data);
    } catch (error) {
      log.error({ error }, `[RedisSessionStore] Error getting session ${sessionId}`);
      return null;
    }
  }

  /**
   * Store or update session metadata
   */
  async set(sessionId: string, data: SessionMetadata): Promise<void> {
    try {
      const key = this.getKey(sessionId);
      const value = JSON.stringify(data);

      await this.client.set(key, value, "EX", this.defaultTTL);
    } catch (error) {
      log.error({ error }, `[RedisSessionStore] Error setting session ${sessionId}`);
      throw error;
    }
  }

  /**
   * Delete a session
   */
  async delete(sessionId: string): Promise<void> {
    try {
      const key = this.getKey(sessionId);
      await this.client.del(key);
    } catch (error) {
      log.error({ error }, `[RedisSessionStore] Error deleting session ${sessionId}`);
      throw error;
    }
  }

  /**
   * Check if a session exists
   */
  async has(sessionId: string): Promise<boolean> {
    try {
      const key = this.getKey(sessionId);
      const exists = await this.client.exists(key);

      return exists;
    } catch (error) {
      log.error({ error }, `[RedisSessionStore] Error checking session ${sessionId}`);
      return false;
    }
  }

  /**
   * List all session IDs
   *
   * WARNING: Uses KEYS command which blocks Redis. For production systems with
   * many sessions, consider using SCAN instead or maintaining a separate SET of
   * active session IDs.
   */
  async keys(): Promise<string[]> {
    try {
      const pattern = `${this.prefix}*`;
      const keys = await this.client.keys(pattern);

      // Remove prefix from keys to get session IDs
      return keys.map((key) => key.substring(this.prefix.length));
    } catch (error) {
      log.error({ error }, "[RedisSessionStore] Error listing session keys:");
      return [];
    }
  }

  /**
   * Store session metadata with custom TTL (time-to-live)
   */
  async setWithTTL(sessionId: string, data: SessionMetadata, ttlMs: number): Promise<void> {
    try {
      const key = this.getKey(sessionId);
      const value = JSON.stringify(data);
      const ttlSeconds = Math.ceil(ttlMs / 1000);

      await this.client.set(key, value, "EX", ttlSeconds);
    } catch (error) {
      log.error({ error }, `[RedisSessionStore] Error setting session ${sessionId} with TTL`);
      throw error;
    }
  }

  /**
   * Close Redis connection
   * Should be called when shutting down the server
   */
  async close(): Promise<void> {
    try {
      await this.client.close();
    } catch (error) {
      log.error({ error }, "[RedisSessionStore] Error closing Redis connection:");
      throw error;
    }
  }

  /**
   * Clear all sessions (useful for testing)
   * WARNING: This will delete all sessions with the configured prefix
   *
   * NOTE: Uses KEYS command which blocks Redis. This is acceptable for testing
   * but should be avoided in production with large datasets.
   */
  async clear(): Promise<void> {
    try {
      const pattern = `${this.prefix}*`;
      const keys = await this.client.keys(pattern);

      if (keys.length > 0) {
        await this.client.del(...keys);
      }
    } catch (error) {
      log.error({ error }, "[RedisSessionStore] Error clearing sessions:");
      throw error;
    }
  }
}

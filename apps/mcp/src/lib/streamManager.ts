import type { Redis } from "ioredis";
import type { StreamManager } from "mcp-use/server";
import { log } from "@/log";

/**
 * Configuration for Redis stream manager
 */
export interface RedisStreamManagerConfig {
  /**
   * Redis client for Pub/Sub subscriptions
   * Should be a separate client from the main Redis client
   */
  pubSubClient: Redis;

  /**
   * Redis client for checking session availability
   * Can be shared with SessionStore
   */
  client: Redis;

  /**
   * Channel prefix for Pub/Sub (default: "mcp:stream:")
   */
  prefix?: string;

  /**
   * Heartbeat interval in seconds to keep sessions alive (default: 10)
   * Redis keys expire after this interval * 2
   */
  heartbeatInterval?: number;
}

/**
 * Redis-backed stream management for distributed SSE connections
 *
 * Enables notifications, sampling, and resource subscriptions to work across
 * multiple server instances using Redis Pub/Sub.
 *
 * Architecture:
 * 1. Client connects to Server A → creates SSE stream
 * 2. Server A subscribes to Redis channel `mcp:stream:{sessionId}`
 * 3. Client makes request → Load balancer routes to Server B
 * 4. Server B sends notification → publishes to Redis channel
 * 5. Server A receives Redis message → pushes to SSE stream → Client gets notification
 *
 * @example
 * ```typescript
 * import { MCPServer, RedisStreamManager } from 'mcp-use/server';
 * import { createClient } from 'redis';
 *
 * // Create two separate Redis clients (required for Pub/Sub)
 * const redis = createClient({ url: process.env.REDIS_URL });
 * const pubSubRedis = redis.duplicate();
 *
 * await redis.connect();
 * await pubSubRedis.connect();
 *
 * const streamManager = new RedisStreamManager({
 *   client: redis,
 *   pubSubClient: pubSubRedis
 * });
 *
 * const server = new MCPServer({
 *   name: 'my-server',
 *   version: '1.0.0',
 *   streamManager
 * });
 * ```
 */
export class RedisStreamManager implements StreamManager {
  private pubSubClient: Redis;
  private client: Redis;
  private prefix: string;
  private heartbeatInterval: number;
  private textEncoder = new TextEncoder();

  /**
   * Map of local controllers (only on this server instance)
   * Key: sessionId, Value: controller
   */
  private localControllers = new Map<string, ReadableStreamDefaultController>();

  /**
   * Map of heartbeat intervals for keeping sessions alive
   * Key: sessionId, Value: interval timer
   */
  private heartbeats = new Map<string, NodeJS.Timeout>();

  /**
   * Unique identifier for this server instance, used for request/response routing.
   */
  private serverId = crypto.randomUUID();

  /**
   * Handler for responses forwarded from other server instances.
   */
  private forwardedResponseHandler?: (message: unknown, sessionId: string) => void;

  /**
   * Whether the server-level response channel subscription is active.
   */
  private serverChannelSubscribed = false;

  constructor(config: RedisStreamManagerConfig) {
    this.pubSubClient = config.pubSubClient;
    this.client = config.client;
    this.prefix = config.prefix ?? "mcp:stream:";
    this.heartbeatInterval = config.heartbeatInterval ?? 10; // 10 seconds
  }

  /**
   * Get the Redis channel name for a session
   */
  private getChannel(sessionId: string): string {
    return `${this.prefix}${sessionId}`;
  }

  /**
   * Get the Redis key for tracking active sessions
   */
  private getAvailableKey(sessionId: string): string {
    return `available:${this.prefix}${sessionId}`;
  }

  /**
   * Get the Redis key for the active sessions SET
   */
  private getActiveSessionsKey(): string {
    return `${this.prefix}active`;
  }

  /**
   * Register an active SSE stream and subscribe to Redis channel.
   * Idempotent: if the session already has a subscription, it is cleaned up first.
   */
  async create(sessionId: string, controller: ReadableStreamDefaultController): Promise<void> {
    try {
      // Clean up any existing subscription for this session to avoid duplicates
      // (e.g., client reconnects their SSE stream).
      if (this.localControllers.has(sessionId)) {
        const oldHeartbeat = this.heartbeats.get(sessionId);
        if (oldHeartbeat) {
          clearInterval(oldHeartbeat);
          this.heartbeats.delete(sessionId);
        }
        const channel = this.getChannel(sessionId);
        const deleteChannel = `delete:${channel}`;
        try {
          await this.pubSubClient.unsubscribe?.(channel);
          await this.pubSubClient.unsubscribe?.(deleteChannel);
        } catch {
          // May fail if not subscribed yet — safe to ignore
        }
      }

      // Store controller locally
      this.localControllers.set(sessionId, controller);

      // Mark session as available in Redis
      const availableKey = this.getAvailableKey(sessionId);
      await this.client.set(availableKey, "active");

      // Set expiry - support both node-redis v5+ and ioredis
      await this.client.expire(availableKey, this.heartbeatInterval * 2);

      // Add sessionId to active sessions SET for efficient broadcast
      const activeSessionsKey = this.getActiveSessionsKey();
      await this.client.sadd(activeSessionsKey, sessionId);
      await this.client.expire(activeSessionsKey, this.heartbeatInterval * 2);

      // Set up heartbeat to keep session alive
      const heartbeat = setInterval(async () => {
        try {
          await this.client.expire(availableKey, this.heartbeatInterval * 2);
          // Also refresh the active sessions SET expiry
          const activeSessionsKey = this.getActiveSessionsKey();
          await this.client.expire(activeSessionsKey, this.heartbeatInterval * 2);
        } catch (error) {
          log.warn({ error }, `[RedisStreamManager] Heartbeat failed for session ${sessionId}`);
        }
      }, this.heartbeatInterval * 1000);

      this.heartbeats.set(sessionId, heartbeat);

      // Subscribe to Redis Pub/Sub channel for this session
      const channel = this.getChannel(sessionId);
      if (!this.pubSubClient.subscribe) {
        throw new Error("[RedisStreamManager] Redis client does not support subscribe method");
      }
      await this.pubSubClient.subscribe(channel);
      this.pubSubClient.on("message", (recvChannel, message) => {
        if (recvChannel === channel) {
          const localController = this.localControllers.get(sessionId);
          if (localController) {
            try {
              localController.enqueue(this.textEncoder.encode(message));
            } catch {
              // Client disconnected or stream closed - remove stale entry
              this.localControllers.delete(sessionId);
            }
          }
        }
      });

      // Also subscribe to delete channel
      const deleteChannel = `delete:${this.getChannel(sessionId)}`;
      await this.pubSubClient.subscribe(deleteChannel);
      this.pubSubClient.on("message", async (recvChannel, message) => {
        if (recvChannel === deleteChannel) {
          try {
            await this.delete(sessionId);
          } catch (error) {
            log.error({ error }, `[RedisStreamManager] Error deleting stream for ${sessionId}`);
          }
        }
      });

      console.log(`[RedisStreamManager] Created stream for session ${sessionId}`);
    } catch (error) {
      console.error(`[RedisStreamManager] Error creating stream for ${sessionId}:`, error);
      throw error;
    }
  }

  /**
   * Send data to sessions via Redis Pub/Sub
   *
   * This works across distributed servers - any server with an active
   * SSE connection for the target session will receive and forward the message.
   *
   * Note: Uses the regular client (not pubSubClient) for publishing.
   * In node-redis v5+, clients in subscriber mode cannot publish.
   */
  async send(sessionIds: string[] | undefined, data: string): Promise<void> {
    try {
      if (!sessionIds) {
        // Broadcast to ALL active sessions across all servers
        // Use SET-based tracking instead of KEYS for non-blocking operation
        const activeSessionsKey = this.getActiveSessionsKey();
        const sessionIds = await this.client.smembers(activeSessionsKey);
        for (const sessionId of sessionIds) {
          const channel = this.getChannel(sessionId);
          // Use regular client for publishing (pubSubClient is in subscriber mode)
          if (!this.client.publish) {
            throw new Error("[RedisStreamManager] Redis client does not support publish method");
          }
          await this.client.publish(channel, data);
        }
      } else {
        // Send to specific sessions
        for (const sessionId of sessionIds) {
          const channel = this.getChannel(sessionId);
          // Use regular client for publishing (pubSubClient is in subscriber mode)
          if (!this.client.publish) {
            throw new Error("[RedisStreamManager] Redis client does not support publish method");
          }
          await this.client.publish(channel, data);
        }
      }
    } catch (error) {
      log.error({ error }, "[RedisStreamManager] Error sending to sessions:");
      throw error;
    }
  }

  /**
   * Remove an active SSE stream
   */
  async delete(sessionId: string): Promise<void> {
    try {
      // Stop heartbeat
      const heartbeat = this.heartbeats.get(sessionId);
      if (heartbeat) {
        clearInterval(heartbeat);
        this.heartbeats.delete(sessionId);
      }

      // Unsubscribe from Redis channels
      const channel = this.getChannel(sessionId);
      const deleteChannel = `delete:${channel}`;

      if (!this.pubSubClient.unsubscribe) {
        throw new Error("[RedisStreamManager] Redis client does not support unsubscribe method");
      }
      await this.pubSubClient.unsubscribe(channel);
      await this.pubSubClient.unsubscribe(deleteChannel);

      // Publish delete message to notify other servers (use regular client for publishing)
      if (!this.client.publish) {
        throw new Error("[RedisStreamManager] Redis client does not support publish method");
      }
      await this.client.publish(deleteChannel, "");

      // Delete availability key
      await this.client.del(this.getAvailableKey(sessionId));

      // Remove sessionId from active sessions SET
      const activeSessionsKey = this.getActiveSessionsKey();
      await this.client.srem(activeSessionsKey, sessionId);

      // Close local controller if exists
      const controller = this.localControllers.get(sessionId);
      if (controller) {
        try {
          controller.close();
        } catch (error) {
          log.debug({ error }, `[RedisStreamManager] Controller already closed for ${sessionId}`);
        }
        this.localControllers.delete(sessionId);
      }

      log.info(`[RedisStreamManager] Deleted stream for session ${sessionId}`);
    } catch (error) {
      log.error({ error }, `[RedisStreamManager] Error deleting stream for ${sessionId}`);
      throw error;
    }
  }

  /**
   * Check if a session has an active stream (on ANY server)
   */
  async has(sessionId: string): Promise<boolean> {
    try {
      const availableKey = this.getAvailableKey(sessionId);
      const exists = await this.client.exists(availableKey);

      return exists > 0;
    } catch (error) {
      log.error({ error }, `[RedisStreamManager] Error checking session ${sessionId}`);
      return false;
    }
  }

  /**
   * Close all connections and cleanup
   */
  async close(): Promise<void> {
    try {
      // Clear all heartbeats
      for (const heartbeat of this.heartbeats.values()) {
        clearInterval(heartbeat);
      }
      this.heartbeats.clear();

      // Delete only availability keys for sessions owned by THIS server instance
      // This is important when multiple servers share the same Redis instance
      const activeSessionsKey = this.getActiveSessionsKey();
      const sessionIdsToCleanup = Array.from(this.localControllers.keys());

      for (const sessionId of sessionIdsToCleanup) {
        // Delete availability key
        await this.client.del(this.getAvailableKey(sessionId));

        // Remove from active sessions SET
        await this.client.srem(activeSessionsKey, sessionId);
      }

      // Close all local controllers
      for (const controller of this.localControllers.values()) {
        try {
          controller.close();
        } catch (error) {
          // Ignore
        }
      }
      this.localControllers.clear();

      log.info("[RedisStreamManager] Closed all streams");
    } catch (error) {
      log.error({ error }, "[RedisStreamManager] Error during close:");
      throw error;
    }
  }

  /**
   * Get count of active local streams on this server instance
   */
  get localSize(): number {
    return this.localControllers.size;
  }

  // --- Distributed request/response routing ---

  private getRequestRouteKey(sessionId: string, requestId: string | number): string {
    return `${this.prefix}req-route:${sessionId}:${requestId}`;
  }

  private getServerChannel(): string {
    return `${this.prefix}server:${this.serverId}`;
  }

  /**
   * Register a pending outbound server-to-client request so the response
   * can be routed back to this server instance from any other instance.
   */
  async registerOutboundRequest(requestId: string | number, sessionId: string): Promise<void> {
    const key = this.getRequestRouteKey(sessionId, requestId);
    const value = JSON.stringify({
      serverId: this.serverId,
      sessionId,
    });
    await this.client.set(key, value);
    await this.client.expire(key, 300); // 5 min TTL
  }

  /**
   * Check if an inbound JSON-RPC response should be forwarded to another server.
   * If so, publish it to the originating server's channel and return true.
   */
  async forwardInboundResponse(
    message: { id: string | number; [key: string]: unknown },
    sessionId: string,
  ): Promise<boolean> {
    const key = this.getRequestRouteKey(sessionId, message.id);
    const raw = await this.client.get(key);
    if (!raw) return false;

    let routeInfo: { serverId: string; sessionId: string };
    try {
      routeInfo = JSON.parse(raw);
    } catch {
      return false;
    }

    if (routeInfo.serverId === this.serverId) {
      // Local — the SDK Protocol on this server will handle it directly.
      return false;
    }

    // Forward the response to the originating server's channel
    const targetChannel = `${this.prefix}server:${routeInfo.serverId}`;
    if (!this.client.publish) {
      throw new Error("[RedisStreamManager] Redis client does not support publish method");
    }
    await this.client.publish(
      targetChannel,
      JSON.stringify({ response: message, sessionId: routeInfo.sessionId }),
    );

    // Clean up the routing key
    await this.client.del(key);
    return true;
  }

  /**
   * Register a handler for responses forwarded from other server instances.
   * Subscribes to this server's dedicated Pub/Sub channel.
   */
  onForwardedResponse(handler: (message: unknown, sessionId: string) => void): void {
    this.forwardedResponseHandler = handler;

    if (this.serverChannelSubscribed) return;
    this.serverChannelSubscribed = true;

    const serverChannel = this.getServerChannel();
    if (!this.pubSubClient.subscribe) {
      log.warn(
        "[RedisStreamManager] Redis client does not support subscribe — response forwarding disabled",
      );
      return;
    }
    this.pubSubClient.subscribe(serverChannel);
    this.pubSubClient.on("message", (recvChannel, message) => {
      if (recvChannel === serverChannel) {
        try {
          const { response, sessionId } = JSON.parse(message);
          this.forwardedResponseHandler?.(response, sessionId);
        } catch (error) {
          log.warn({ error }, "[RedisStreamManager] Failed to parse forwarded response:");
        }
      }
    });
  }
}

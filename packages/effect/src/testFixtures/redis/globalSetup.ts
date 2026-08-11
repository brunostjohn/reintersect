import type { TestProject } from "vitest/node";
import { RedisContainer } from "@testcontainers/redis";

const REDIS_IMAGE = "redis:latest";

export async function setup(project: TestProject) {
  const container = await new RedisContainer(REDIS_IMAGE)
    .withCommand(["redis-server", "--databases", "256"])
    .start();

  project.provide("redisUrl", container.getConnectionUrl());

  return () => container.stop();
}

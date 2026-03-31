import { Queue } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import { redis } from "@/redis";

export const backgroundJobs = new Queue("{reintersect-background-jobs}", {
  // @ts-expect-error - this is still redis
  connection: redis,
  telemetry: new BullMQOtel("background-jobs"),
});

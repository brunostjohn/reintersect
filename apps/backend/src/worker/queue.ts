import { Queue } from "bullmq";
import { redis } from "@/worker/redis";
import { BullMQOtel } from "bullmq-otel";

export const backgroundJobs = new Queue("{reintersect-background-jobs}", {
  connection: redis,
  telemetry: new BullMQOtel("background-jobs"),
});

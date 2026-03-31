import { Queue } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import { redis } from "@/db";

export const backgroundJobs = new Queue("{reintersect-background-jobs}", {
  // @ts-expect-error - errors because our type union is different than theirs
  connection: redis,
  telemetry: new BullMQOtel("background-jobs"),
});

import { Queue } from "bullmq";
import { redis } from "@/db";

export const backgroundJobs = new Queue("{reintersect-background-jobs}", {
  connection: redis,
});

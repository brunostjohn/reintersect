import { BunRuntime } from "@effect/platform-bun";
import { Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { PAGE_RENDER_DRAIN_REQUEST } from "#jobs/backfillPageRenders";

Effect.gen(function* () {
  const schedule = yield* BackgroundJobs;

  const job = yield* schedule("backfill-page-renders", PAGE_RENDER_DRAIN_REQUEST);

  yield* Effect.logInfo("Page render backfill enqueued", { jobId: job.id });
}).pipe(Effect.provide(BackgroundJobs.Default), Effect.scoped, BunRuntime.runMain);

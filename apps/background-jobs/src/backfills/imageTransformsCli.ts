import { BunRuntime } from "@effect/platform-bun";
import { Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { RECONCILE_DRAIN_REQUEST } from "#jobs/reconcileImageTransforms";

Effect.gen(function* () {
  const schedule = yield* BackgroundJobs;

  const job = yield* schedule("reconcile-image-transforms", RECONCILE_DRAIN_REQUEST);

  yield* Effect.logInfo("Image transform backfill enqueued", { jobId: job.id });
}).pipe(Effect.provide(BackgroundJobs.Default), Effect.scoped, BunRuntime.runMain);

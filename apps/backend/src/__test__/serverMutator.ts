import { TestLayer as BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { TestLayer } from "@reintersect/effect/test";
import { Layer } from "effect";
import { createAllDbsLayer } from "@/__test__/db";

export const createServerTestLayer = ({ seed }: { seed: boolean }) => {
  const dbLayer = createAllDbsLayer({ seed });

  return Layer.mergeAll(dbLayer, TestLayer, BackgroundJobsTestLayer);
};

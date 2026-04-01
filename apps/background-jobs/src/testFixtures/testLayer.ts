import { Layer } from "effect";
import { BackgroundJobsTestLayer } from "@/testFixtures/backgroundJobs";
import { NotificationsTestLayer } from "@/testFixtures/notifications";

export const TestLayer = Layer.mergeAll(BackgroundJobsTestLayer, NotificationsTestLayer);

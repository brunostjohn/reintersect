/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { cluster } = await import("../cluster");
const { commonEnv } = await import("./env");
const { replicationBucket } = await import("../buckets");

const replicationManager = new sst.aws.Service("ReplicationManager", {
  cluster,
  cpu: $app.stage === "production" ? "2 vCPU" : "0.5 vCPU",
  memory: $app.stage === "production" ? "4 GB" : "1 GB",
  architecture: "arm64",
  image: commonEnv.ZERO_IMAGE_URL,
  link: [replicationBucket],
  wait: true,
  health: {
    command: ["CMD-SHELL", "curl -f http://localhost:4849/ || exit 1"],
    interval: "5 seconds",
    retries: 3,
    startPeriod: "300 seconds",
  },
  environment: {
    ...commonEnv,
    ZERO_LITESTREAM_BACKUP_URL: $interpolate`s3://${replicationBucket.name}/backup`,
    ZERO_NUM_SYNC_WORKERS: "0",
  },
  loadBalancer: {
    public: false,
    ports: [
      {
        listen: "80/http",
        forward: "4849/http",
      },
    ],
  },
  transform: {
    service: {
      healthCheckGracePeriodSeconds: 600,
    },
    target: {
      healthCheck: {
        enabled: true,
        path: "/keepalive",
        protocol: "HTTP",
        interval: 5,
        healthyThreshold: 2,
        timeout: 3,
      },
    },
  },
});

export { replicationManager };

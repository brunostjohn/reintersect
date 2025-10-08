/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { cluster } = await import("../cluster");
const { commonEnv } = await import("./env");
const { replicationBucket } = await import("../buckets");
const { replicationManager } = await import("./replicationManager");
const { CLOUDFLARE_ZONE_ID, DOMAIN, INTERNAL_PFX } = await import("../constants");

const viewSyncer = new sst.aws.Service("ViewSyncer", {
  cluster,
  cpu: "1 vCPU",
  memory: "2 GB",
  architecture: "arm64",
  storage: $app.stage === "production" ? "50 GB" : "20 GB",
  image: commonEnv.ZERO_IMAGE_URL,
  link: [replicationBucket],
  health: {
    command: ["CMD-SHELL", "curl -f http://localhost:4848/ || exit 1"],
    interval: "5 seconds",
    retries: 3,
    startPeriod: "300 seconds",
  },
  environment: {
    ...commonEnv,
    ZERO_CHANGE_STREAMER_URI: replicationManager.url,
  },
  loadBalancer: {
    domain: {
      name:
        $app.stage === "production"
          ? `panopticon.${DOMAIN}`
          : `${$app.stage}.panopticon${INTERNAL_PFX}.${DOMAIN}`,
      dns: sst.cloudflare.dns({
        zone: CLOUDFLARE_ZONE_ID,
      }),
    },
    ports: [
      {
        listen: "443/https",
        forward: "4848/http",
      },
      {
        listen: "80/http",
        redirect: "443/https",
      },
    ],
  },
  logging: {
    retention: "1 month",
  },
  scaling: {
    cpuUtilization: 60,
    min: $app.stage === "production" ? 2 : 1,
    max: $app.stage === "production" ? 4 : 1,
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
      stickiness: {
        enabled: true,
        type: "lb_cookie",
        cookieDuration: 120,
      },
    },
  },
});

export { viewSyncer };

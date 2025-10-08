/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const { vpc } = await import("./vpc");

const { bastiConnectSecurityGroup } = await import("./basti");

const redis = new sst.aws.Redis("BackendRedis", {
  vpc,
  cluster: { nodes: $app.stage === "production" ? 2 : 1 },
  engine: "valkey",
  version: "7.2",
  instance: $app.stage === "production" ? "t4g.micro" : "t4g.micro",
  dev: {
    port: 6379,
    host: "localhost",
    username: "redis",
  },
  parameters: {
    "maxmemory-policy": "noeviction",
  },
  transform: {
    cluster: (args) => {
      // @ts-expect-error - this works but its a lil hacky
      args.securityGroupIds.apply((groupIds) => {
        groupIds.push(bastiConnectSecurityGroup.id);
      });
    },
  },
});

export { redis };

/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const { bastiConnectSecurityGroup } = await import("./basti");
const { vpc } = await import("./vpc");

const database = new sst.aws.Aurora("BackendDatabase", {
  vpc,
  engine: "postgres",
  version: "16.8",
  database: "reintersect",
  username: "postgres",
  replicas: 0,
  scaling: {
    min: $app.stage === "production" ? "1 ACU" : "0.5 ACU",
    max: $app.stage === "production" ? "2 ACU" : "1 ACU",
  },
  transform: {
    clusterParameterGroup: {
      parameters: [
        {
          name: "rds.logical_replication",
          value: "1",
          applyMethod: "pending-reboot",
        },
      ],
    },
    cluster: (args) => {
      // @ts-expect-error - this works but its a lil hacky
      args.vpcSecurityGroupIds?.apply((groupIds) => {
        groupIds.push(bastiConnectSecurityGroup.id);
      });
    },
  },
  dev: {
    username: "postgres",
    password: "postgres",
    database: "postgres",
    host: "localhost",
    port: 5432,
  },
});

export { database };

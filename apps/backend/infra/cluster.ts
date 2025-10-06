/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const { vpc } = await import("./vpc");

const cluster = new sst.aws.Cluster("BackendCluster", { vpc });

export { cluster };

/* eslint-disable */
/// <reference path="../.sst/platform/config.d.ts" />

const vpc = new sst.aws.Vpc("BackendVPC", { bastion: true });

export { vpc };

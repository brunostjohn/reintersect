/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { backendService } = await import("./service");
const { lbTargetGroup } = await import("./lbTargetGroup");
const { backendLb } = await import("./lb");
const { lbSecurityGroup } = await import("./lbSecurityGroup");
const { vpc } = await import("../vpc");
const { wafAcl } = await import("./wafAcl");
const { backendListener } = await import("./lbListener");

export { backendService, lbTargetGroup, backendLb, lbSecurityGroup, vpc, wafAcl, backendListener };

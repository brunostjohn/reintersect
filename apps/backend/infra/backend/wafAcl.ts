/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { backendService } = await import("./service");

const wafAcl = new aws.wafv2.WebAcl("BackendServiceAlbWebAcl", {
  scope: "REGIONAL",
  defaultAction: { allow: {} },
  rules: [
    {
      name: "BlockMetricsPath",
      priority: 1,
      action: { block: {} },
      statement: {
        byteMatchStatement: {
          fieldToMatch: { uriPath: {} },
          positionalConstraint: "EXACTLY",
          searchString: "/metrics",
          textTransformations: [
            {
              priority: 0,
              type: "NONE",
            },
          ],
        },
      },
      visibilityConfig: {
        cloudwatchMetricsEnabled: true,
        metricName: "BlockMetricsPath",
        sampledRequestsEnabled: true,
      },
    },
    {
      name: "BlockHealthPath",
      priority: 2,
      action: { block: {} },
      statement: {
        byteMatchStatement: {
          fieldToMatch: { uriPath: {} },
          positionalConstraint: "EXACTLY",
          searchString: "/healthz",
          textTransformations: [
            {
              priority: 0,
              type: "NONE",
            },
          ],
        },
      },
      visibilityConfig: {
        cloudwatchMetricsEnabled: true,
        metricName: "BlockHealthPath",
        sampledRequestsEnabled: true,
      },
    },
    {
      name: "BlockZeroPrefix",
      priority: 3,
      action: { block: {} },
      statement: {
        byteMatchStatement: {
          fieldToMatch: { uriPath: {} },
          positionalConstraint: "STARTS_WITH",
          searchString: "/zero/",
          textTransformations: [
            {
              priority: 0,
              type: "NONE",
            },
          ],
        },
      },
      visibilityConfig: {
        cloudwatchMetricsEnabled: true,
        metricName: "BlockZeroPrefix",
        sampledRequestsEnabled: true,
      },
    },
    {
      name: "BlockWorkflowPath",
      priority: 4,
      action: { block: {} },
      statement: {
        byteMatchStatement: {
          fieldToMatch: { uriPath: {} },
          positionalConstraint: "STARTS_WITH",
          searchString: "/.well-known/workflow",
          textTransformations: [
            {
              priority: 0,
              type: "NONE",
            },
          ],
        },
      },
      visibilityConfig: {
        cloudwatchMetricsEnabled: true,
        metricName: "BlockWorkflowPath",
        sampledRequestsEnabled: true,
      },
    },
  ],
  visibilityConfig: {
    cloudwatchMetricsEnabled: true,
    metricName: "BlockMetricsZeroPaths",
    sampledRequestsEnabled: true,
  },
});

if (!$app.stage.startsWith("local")) {
  backendService.nodes.loadBalancer.arn.apply((arn) => {
    new aws.wafv2.WebAclAssociation("BackendServiceAlbWebAclAssociation", {
      resourceArn: arn,
      webAclArn: wafAcl.arn,
    });
  });
}

export { wafAcl };

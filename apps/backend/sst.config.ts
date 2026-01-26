/* eslint-disable */
/// <reference path="./.sst/platform/config.d.ts" />
export default $config({
  app(input) {
    return {
      name: "reintersect-backend",
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: ["production"].includes(input?.stage),
      home: "cloudflare",
      providers: {
        aws: {
          profile: process.env.IN_GHA
            ? undefined
            : input.stage === "production"
              ? "reintersect-prod"
              : "reintersect-dev",
          region: "eu-west-1",
        },
        cloudflare: "6.10.0",
        awsx: "3.0.0",
      },
    };
  },
  async run() {
    await import("./infra");
  },
});

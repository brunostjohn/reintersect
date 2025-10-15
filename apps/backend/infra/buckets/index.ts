/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { aphrodite, aphroditeRouter } = await import("./aphrodite");
const { apollo, apolloRouter } = await import("./apollo");
const { replicationBucket } = await import("./replication");
const { keypairId, cdnKeyGroup } = await import("./keygroup");
await import("./hermes");

export {
  aphrodite,
  aphroditeRouter,
  apollo,
  apolloRouter,
  replicationBucket,
  keypairId,
  cdnKeyGroup,
};

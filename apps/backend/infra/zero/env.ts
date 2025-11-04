/* eslint-disable */
/// <reference path="../../.sst/platform/config.d.ts" />

const { backendLb } = await import("../backend/lb");
const { zeroPostgresConnectionString, zeroAdminPassword } = await import("../secrets");
const { zeroVersion } = await import("./version");

export const commonEnv = {
  ZERO_PUSH_URL: $interpolate`http://${backendLb.dnsName}/zero/push`,
  ZERO_GET_QUERIES_URL: $interpolate`http://${backendLb.dnsName}/zero/queries`,
  ZERO_UPSTREAM_DB: zeroPostgresConnectionString.value,
  ZERO_CVR_DB: zeroPostgresConnectionString.value,
  ZERO_CHANGE_DB: zeroPostgresConnectionString.value,
  ZERO_REPLICA_FILE: "sync-replica.db",
  ZERO_IMAGE_URL: `rocicorp/zero:${zeroVersion}`,
  ZERO_CVR_MAX_CONNS: "10",
  ZERO_UPSTREAM_MAX_CONNS: "10",
  ZERO_AUTH_JWKS_URL: $interpolate`http://${backendLb.dnsName}/auth/jwks`,
  ZERO_GET_QUERIES_FORWARD_COOKIES: "true",
  ZERO_MUTATE_FORWARD_COOKIES: "true",
  ZERO_ADMIN_PASSWORD: zeroAdminPassword.value,
};

import type { NetworkPolicy, Sandbox as SdkSandbox } from "@vercel/sandbox";
import { Array, Effect, Equal, HashSet, Option, Record } from "effect";
import { vercelSandboxSdkEffect } from "./sdk";

type CustomNetworkPolicy = Extract<NetworkPolicy, object>;

const allowedHosts = ({ allow = [] }: CustomNetworkPolicy) =>
  Array.isArray(allow) ? allow : Record.keys(allow);

const hasRules = ({ allow = [] }: CustomNetworkPolicy) =>
  !Array.isArray(allow) && Record.some(allow, Array.isNonEmptyReadonlyArray);

const sameEntries = (first: ReadonlyArray<string> = [], second: ReadonlyArray<string> = []) =>
  Equal.equals(HashSet.fromIterable(first), HashSet.fromIterable(second));

const permitsEveryHost = (policy: NetworkPolicy) =>
  policy === "allow-all" ||
  (policy !== "deny-all" &&
    Array.contains(allowedHosts(policy), "*") &&
    Array.isEmptyReadonlyArray(policy.subnets?.deny ?? []));

const sameCustomPolicy = (current: CustomNetworkPolicy, requested: CustomNetworkPolicy) =>
  !(hasRules(current) || hasRules(requested)) &&
  sameEntries(allowedHosts(current), allowedHosts(requested)) &&
  sameEntries(current.subnets?.allow, requested.subnets?.allow) &&
  sameEntries(current.subnets?.deny, requested.subnets?.deny);

const networkPolicyApplied = (current: NetworkPolicy, requested: NetworkPolicy) => {
  if (requested === "allow-all") return permitsEveryHost(current);
  if (requested === "deny-all" || current === "allow-all" || current === "deny-all")
    return current === requested;

  return sameCustomPolicy(current, requested);
};

const withoutCredentialRules = (policy: NetworkPolicy): Option.Option<NetworkPolicy> => {
  if (policy === "allow-all" || policy === "deny-all" || !hasRules(policy)) return Option.none();
  if (permitsEveryHost(policy)) return Option.some("allow-all");

  return Option.some({ ...policy, allow: allowedHosts(policy) });
};

const currentNetworkPolicy = (sandbox: SdkSandbox) =>
  Effect.try(() => sandbox.currentSession().networkPolicy).pipe(
    Effect.orElseSucceed(() => sandbox.networkPolicy),
    Effect.map(Option.fromNullable),
  );

export const applyNetworkPolicy = Effect.fn("vercelSandbox.applyNetworkPolicy")(function* (
  sandbox: SdkSandbox,
  networkPolicy: NetworkPolicy,
) {
  const current = yield* currentNetworkPolicy(sandbox);
  if (Option.exists(current, (policy) => networkPolicyApplied(policy, networkPolicy))) return;

  yield* vercelSandboxSdkEffect({
    operation: "sandbox.updateNetworkPolicy",
    resourceId: sandbox.name,
    try: (signal) => sandbox.update({ networkPolicy }, { signal }),
  });
});

export const clearCredentialRules = Effect.fn("vercelSandbox.clearCredentialRules")(function* (
  sandbox: SdkSandbox,
) {
  const current = yield* currentNetworkPolicy(sandbox);
  const cleared = Option.flatMap(current, withoutCredentialRules);

  if (Option.isNone(cleared)) return;

  yield* vercelSandboxSdkEffect({
    operation: "sandbox.clearCredentialRules",
    resourceId: sandbox.name,
    try: (signal) => sandbox.update({ networkPolicy: cleared.value }, { signal }),
  });
});

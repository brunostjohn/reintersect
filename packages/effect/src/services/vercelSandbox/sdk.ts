import { Effect } from "effect";
import { toVercelSandboxError, type VercelSandboxError } from "./errors";

interface VercelSandboxSdkEffectOptions<A> {
  readonly operation: string;
  readonly resourceId?: string;
  readonly try: (signal: AbortSignal) => Promise<A>;
}

export const vercelSandboxSdkEffect = <A>({
  operation,
  resourceId,
  try: attempt,
}: VercelSandboxSdkEffectOptions<A>) =>
  Effect.tryPromise({
    try: attempt,
    catch: (error): VercelSandboxError => toVercelSandboxError({ error, operation, resourceId }),
  }).pipe(
    Effect.withSpan(`vercelSandbox.${operation}`, {
      attributes: resourceId ? { "vercel.sandbox.resource.id": resourceId } : undefined,
    }),
  );

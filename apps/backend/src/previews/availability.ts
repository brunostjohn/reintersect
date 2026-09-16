import type { PreviewRecord } from "#previews/authorize";

export const previewAvailability = ({
  record,
  now,
}: {
  readonly record: PreviewRecord;
  readonly now: number;
}) => {
  const { sandbox, command } = record;

  if (record.state === "Stopped" || sandbox.state === "Stopped" || sandbox.state === "Stopping") {
    return { status: "unavailable", reason: "stopped" } as const;
  }
  if (
    sandbox.state === "Expired" ||
    (sandbox.previewMaxUntil !== null && sandbox.previewMaxUntil.getTime() <= now)
  ) {
    return { status: "unavailable", reason: "expired" } as const;
  }
  if (
    record.state !== "Active" ||
    sandbox.state !== "Running" ||
    command === null ||
    command.state !== "Running" ||
    sandbox.runtimeSessionId === null ||
    sandbox.previewGatewayOrigin === null ||
    sandbox.previewIdleUntil === null ||
    sandbox.previewMaxUntil === null ||
    sandbox.secret === null
  ) {
    return { status: "unavailable", reason: "waiting_for_server" } as const;
  }
  if (sandbox.previewIdleUntil.getTime() <= now) {
    return { status: "unavailable", reason: "expired" } as const;
  }

  return {
    status: "ready",
    runtimeSessionId: sandbox.runtimeSessionId,
    gatewayOrigin: sandbox.previewGatewayOrigin,
    idleUntil: sandbox.previewIdleUntil,
    maxUntil: sandbox.previewMaxUntil,
    secret: sandbox.secret.ingressSecret,
  } as const;
};

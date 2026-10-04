import { describe, expect, it } from "vitest";
import { useConnectRequest } from "./connectRequest.svelte";

describe("useConnectRequest", () => {
  it("mounts no dialog until a connection is requested", () => {
    expect(useConnectRequest().dialogProps).toBeUndefined();
  });

  it("opens the dialog for the requested connection and keeps it mounted while it closes", () => {
    const connect = useConnectRequest();

    connect.request("connection-1");

    expect(connect.dialogProps).toMatchObject({ open: true, connectionId: "connection-1" });

    connect.dialogProps?.onOpenChange(false);

    expect(connect.dialogProps).toMatchObject({ open: false, connectionId: "connection-1" });

    connect.request(undefined);

    expect(connect.dialogProps).toMatchObject({ open: true, connectionId: undefined });
  });
});

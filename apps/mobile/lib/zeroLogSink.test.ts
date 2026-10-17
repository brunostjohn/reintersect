/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { zeroLogSink } from "./zeroLogSink";

const zeroError = (name: string, origin: string, kind: string) =>
  Object.assign(new Error(`${kind} happened`), {
    name,
    errorBody: { kind, message: `${kind} happened`, origin },
  });

const clientError = (kind: string) => zeroError("ClientError", "client", kind);

const spyConsole = () => ({
  debug: jest.spyOn(console, "debug").mockImplementation(() => undefined),
  error: jest.spyOn(console, "error").mockImplementation(() => undefined),
  info: jest.spyOn(console, "info").mockImplementation(() => undefined),
  warn: jest.spyOn(console, "warn").mockImplementation(() => undefined),
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("zeroLogSink", () => {
  it.each([
    "AbruptClose",
    "CleanClose",
    "ClientClosed",
    "ConnectTimeout",
    "Hidden",
    "Offline",
    "PingTimeout",
    "PullTimeout",
  ])("logs a %s connection error at info so LogBox stays quiet", (kind) => {
    const spies = spyConsole();

    zeroLogSink.log("error", undefined, "Failed to connect", clientError(kind), "Unknown Error", {
      lmid: 3,
    });

    expect(spies.info).toHaveBeenCalledTimes(1);
    expect(spies.error).not.toHaveBeenCalled();
  });

  it("downgrades mutator rejections caused by a lost or closed connection", () => {
    const spies = spyConsole();

    zeroLogSink.log("error", undefined, 'Mutator "x" error on server', clientError("Offline"));
    zeroLogSink.log("error", undefined, 'Mutator "x" error on server', clientError("ClientClosed"));

    expect(spies.info).toHaveBeenCalledTimes(2);
    expect(spies.error).not.toHaveBeenCalled();
  });

  it.each(["offline", "closed", "in error state"])(
    "logs a mutation rejected while Zero is %s at info",
    (state) => {
      const spies = spyConsole();

      zeroLogSink.log(
        "warn",
        undefined,
        `Mutation "posts.create" rejected because Zero is ${state}. Details: gone. See also: https://zero.rocicorp.dev/docs/connection.`,
      );

      expect(spies.info).toHaveBeenCalledTimes(1);
      expect(spies.warn).not.toHaveBeenCalled();
    },
  );

  it("keeps other Zero warnings at warn", () => {
    const spies = spyConsole();

    zeroLogSink.log("warn", undefined, "Slow query materialization (including server/network)");
    zeroLogSink.log("warn", undefined, "Rejected because Zero is offline. Details: gone.");

    expect(spies.warn).toHaveBeenCalledTimes(2);
    expect(spies.info).not.toHaveBeenCalled();
  });

  it.each(["Internal", "InvalidMessage", "NoSocketOrigin", "UnexpectedBaseCookie"])(
    "keeps a %s client error at error",
    (kind) => {
      const spies = spyConsole();

      zeroLogSink.log("error", undefined, "Failed to connect", clientError(kind));

      expect(spies.error).toHaveBeenCalledTimes(1);
      expect(spies.info).not.toHaveBeenCalled();
    },
  );

  it("keeps server, application and plain errors at error", () => {
    const spies = spyConsole();

    zeroLogSink.log(
      "error",
      undefined,
      'Mutator "x" error on server',
      zeroError("ProtocolError", "server", "PushFailed"),
    );
    zeroLogSink.log(
      "error",
      undefined,
      "Failed to connect",
      zeroError("ClientError", "server", "Offline"),
    );
    zeroLogSink.log("error", undefined, 'Mutator "x" app error on server', new Error("boom"));
    zeroLogSink.log("error", undefined, "Got unexpected socket close event", { code: 4000 });

    expect(spies.error).toHaveBeenCalledTimes(4);
    expect(spies.info).not.toHaveBeenCalled();
  });

  it("keeps warnings and debug lines at their own level", () => {
    const spies = spyConsole();

    zeroLogSink.log("warn", undefined, "Failed to connect", clientError("Offline"));
    zeroLogSink.log(
      "debug",
      undefined,
      "Connection attempt timed out",
      clientError("ConnectTimeout"),
    );

    expect(spies.warn).toHaveBeenCalledTimes(1);
    expect(spies.debug).toHaveBeenCalledTimes(1);
    expect(spies.info).not.toHaveBeenCalled();
  });

  it("formats context and errors like Zero's default console sink", () => {
    const spies = spyConsole();
    const error = new Error("boom");

    zeroLogSink.log("error", { wsid: "abc", tagged: undefined }, "Failed", error, 7, null);

    expect(spies.error).toHaveBeenCalledWith(
      "wsid=abc",
      "tagged",
      "Failed",
      JSON.stringify({ name: "Error", message: "boom", stack: error.stack }),
      7,
      null,
    );
  });
});

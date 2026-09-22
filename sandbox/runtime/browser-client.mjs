import { connect } from "node:net";
import {
  CLIENT_EXIT_CONNECT_FAILED,
  CLIENT_EXIT_OK,
  CLIENT_EXIT_OP_ERROR,
  readLine,
} from "./browser-protocol.mjs";

const CONNECT_FAILURES = new Set(["ENOENT", "ECONNREFUSED", "ETIMEDOUT", "ECONNRESET"]);

const [socketPath, encodedRequest] = process.argv.slice(2);
const request = Buffer.from(encodedRequest, "base64");
const socket = connect(socketPath);

socket.once("error", (error) => {
  process.stderr.write(`${error.message}\n`);
  process.exit(
    CONNECT_FAILURES.has(error.code) ? CLIENT_EXIT_CONNECT_FAILED : CLIENT_EXIT_OP_ERROR,
  );
});
socket.once("connect", () => socket.write(request.at(-1) === 0x0a ? request : `${request}\n`));

const line = await readLine(socket).catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exit(CLIENT_EXIT_CONNECT_FAILED);
});

socket.destroy();
process.stdout.write(`${line}\n`);
process.exitCode = JSON.parse(line).ok === true ? CLIENT_EXIT_OK : CLIENT_EXIT_OP_ERROR;

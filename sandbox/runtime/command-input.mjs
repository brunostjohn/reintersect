import { connect } from "node:net";

const [socketPath, encodedInput] = process.argv.slice(2);
const input = Buffer.from(encodedInput, "base64");

await new Promise((resolve, reject) => {
  const socket = connect(socketPath);
  socket.once("error", reject);
  socket.once("connect", () => socket.end(input, resolve));
});

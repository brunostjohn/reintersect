const BINARY_BYTES = 2048;
const BINARY_SEED = 0x9e_37_79_b9;

export const SAMPLE_TYPESCRIPT = `import { Array, Order, pipe } from "effect";

export interface Attachment {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
}

const UNITS = ["B", "KB", "MB", "GB"] as const;

const formatSize = (size: number) => {
  const exponent = Math.min(Math.floor(Math.log(size) / Math.log(1024)), UNITS.length - 1);
  const value = size / 1024 ** exponent;

  return \`\${value.toFixed(exponent === 0 ? 0 : 1)} \${UNITS[exponent]}\`;
};

const bySize = Order.mapInput(Order.number, (attachment: Attachment) => attachment.size);

export const describeAttachments = (attachments: ReadonlyArray<Attachment>) =>
  pipe(
    attachments,
    Array.sort(Order.reverse(bySize)),
    Array.map((attachment) => ({
      title: attachment.fileName,
      subtitle: attachment.size > 0 ? formatSize(attachment.size) : "empty",
      isImage: attachment.mimeType.startsWith("image/"),
    })),
  );
`;

export const SAMPLE_MARKDOWN = `# Release notes

The file preview now opens documents inline.

- PDFs render page by page
- Spreadsheets keep their sheets
- Code files get syntax highlighting

\`\`\`ts
export const greet = (name: string) => \`Hello, \${name}\`;
\`\`\`

Questions go to the #product channel.
`;

export const SAMPLE_CONFIG = `# Sample configuration with no registered MIME type
[server]
host = 127.0.0.1
port = 8080

[preview]
max_bytes = 5242880
kinds = pdf, text, spreadsheet
`;

// biome-ignore-start lint/suspicious/noBitwiseOperators: xorshift32 is defined by shifts and xor
const xorshift = (state: number) => {
  const left = (state ^ (state << 13)) >>> 0;
  const right = (left ^ (left >>> 17)) >>> 0;

  return (right ^ (right << 5)) >>> 0;
};
// biome-ignore-end lint/suspicious/noBitwiseOperators: xorshift32 is defined by shifts and xor

export const buildBinary = () => {
  const states = Array.from({ length: BINARY_BYTES }).reduce<ReadonlyArray<number>>(
    (sequence) => [...sequence, xorshift(sequence.at(-1) ?? BINARY_SEED)],
    [],
  );

  return Uint8Array.from(states, (state) => state % 256);
};

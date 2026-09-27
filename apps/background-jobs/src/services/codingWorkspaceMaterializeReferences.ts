import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { MaterializedReference } from "./codingWorkspaceMaterializeSources";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { sectionsText } from "#webPages/sections";
import { shellQuote } from "./codingWorkspaceHelpers";
import {
  assignMaterializedNames,
  materializedName,
  REFERENCES_FOLDER,
  STATE_NAME,
} from "./codingWorkspaceMaterializeNames";
import { listMaterializedReferences } from "./codingWorkspaceMaterializeSources";
import { CodingWorkspaceMaterializeError } from "./codingWorkspaceMaterializeWrite";

const STATE_PATH = `${REFERENCES_FOLDER}/${STATE_NAME}`;

const ReferenceEntry = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  version: Schema.Int,
  summaryShort: Schema.String,
});

const ReferenceState = Schema.Struct({ entries: Schema.Array(ReferenceEntry) });

type ReferenceEntry = typeof ReferenceEntry.Type;

const EMPTY_STATE: typeof ReferenceState.Type = { entries: [] };

export interface MaterializeReferencesOptions {
  readonly conversationId: string;
  readonly organizationId: string;
  readonly sandbox: VercelSandboxInstance;
}

const readReferenceState = (sandbox: VercelSandboxInstance) =>
  sandbox.readFile({ path: STATE_PATH }).pipe(
    Effect.map((content) =>
      Option.getOrElse(
        Schema.decodeUnknownOption(Schema.parseJson(ReferenceState))(content),
        () => EMPTY_STATE,
      ),
    ),
    Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.succeed(EMPTY_STATE)),
  );

const referenceText = (reference: MaterializedReference, body: string) =>
  pipe(
    [`# ${reference.title} ${reference.url}`, reference.summaryShort.trim(), body],
    Array.filter((block) => block.length > 0),
    Array.join("\n\n"),
    (text) => `${text}\n`,
  );

const loadSidecars = Effect.fn("codingWorkspaceMaterialize.referenceTexts")(function* (
  entries: ReadonlyArray<{ readonly reference: MaterializedReference; readonly name: string }>,
) {
  const db = yield* PrismaService;

  if (entries.length === 0) return [];

  const parts = yield* db.webPageContentPart.findMany({
    where: { webPageId: { in: Array.map(entries, ({ reference }) => reference.webPageId) } },
    orderBy: [{ webPageId: "asc" }, { index: "asc" }],
    select: { webPageId: true, index: true, label: true, text: true, charCount: true },
  });
  const byPage = Array.groupBy(parts, ({ webPageId }) => webPageId);

  return Array.map(entries, ({ name, reference }) => ({
    path: `${REFERENCES_FOLDER}/${name}`,
    content: referenceText(reference, sectionsText(byPage[reference.webPageId] ?? [])),
  }));
});

const prepareFolder = Effect.fn("codingWorkspaceMaterialize.referenceCommand")(function* (
  sandbox: VercelSandboxInstance,
  removed: ReadonlyArray<ReferenceEntry>,
) {
  const paths = Array.map(removed, ({ name }) => shellQuote(`${REFERENCES_FOLDER}/${name}`));
  const result = yield* sandbox.executeCommand({
    command: Array.join(
      [
        `mkdir -p -- ${shellQuote(REFERENCES_FOLDER)}`,
        ...(paths.length === 0 ? [] : [`rm -f -- ${Array.join(paths, " ")}`]),
      ],
      " && ",
    ),
  });

  if (result.exitCode !== 0) {
    return yield* new CodingWorkspaceMaterializeError({
      message: "The references folder could not be prepared.",
    });
  }
});

export const materializeReferences = Effect.fn("codingWorkspaceMaterialize.references")(function* (
  options: MaterializeReferencesOptions,
) {
  const references = yield* listMaterializedReferences(options);
  const state = yield* readReferenceState(options.sandbox);

  if (references.length === 0 && state.entries.length === 0) return [];

  const wanted = HashSet.fromIterable(Array.map(references, ({ webPageId }) => webPageId));
  const known = HashMap.fromIterable(Array.map(state.entries, (entry) => [entry.id, entry]));
  const [kept, removed] = Array.partition(state.entries, ({ id }) => !HashSet.has(wanted, id));
  const named = assignMaterializedNames(
    Array.filterMap(references, (reference) =>
      HashMap.has(known, reference.webPageId)
        ? Option.none()
        : Option.some({
            id: reference.webPageId,
            fileName: `${materializedName(reference.title)}.txt`,
            reference,
          }),
    ),
    Array.map(kept, ({ name }) => name),
  );
  const existing = Array.filterMap(references, (reference) =>
    Option.map(HashMap.get(known, reference.webPageId), (entry) => ({
      reference,
      name: entry.name,
      stale: entry.version !== reference.version || entry.summaryShort !== reference.summaryShort,
    })),
  );
  const current = [
    ...existing,
    ...Array.map(named, ({ name, reference }) => ({ reference, name, stale: true })),
  ];
  const sidecars = yield* loadSidecars(Array.filter(current, ({ stale }) => stale));

  if (sidecars.length > 0 || removed.length > 0) {
    yield* prepareFolder(options.sandbox, removed);
    yield* options.sandbox.writeFiles([
      ...sidecars,
      {
        path: STATE_PATH,
        content: JSON.stringify({
          entries: Array.map(current, ({ name, reference }) => ({
            id: reference.webPageId,
            name,
            version: reference.version,
            summaryShort: reference.summaryShort,
          })),
        }),
      },
    ]);
  }

  yield* Effect.annotateCurrentSpan({
    "references.total": current.length,
    "references.written": sidecars.length,
    "references.removed": removed.length,
  });

  return Array.map(current, ({ name, reference }) => ({
    kind: "reference" as const,
    url: reference.url,
    title: reference.title,
    textPath: `${REFERENCES_FOLDER}/${name}`,
    summaryShort: reference.summaryShort || null,
  }));
});

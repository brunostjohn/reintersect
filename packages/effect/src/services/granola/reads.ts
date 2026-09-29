import type { GranolaError } from "#services/granola/errors";
import type { GranolaRequests } from "#services/granola/request";
import type { GranolaNote, GranolaTranscriptItem } from "#services/granola/schema";
import { Array, Effect, HashMap, Option, pipe, type Redacted, Ref } from "effect";
import {
  GRANOLA_FOLDER_PAGE_LIMIT,
  GRANOLA_FOLDER_PAGE_SIZE,
  GRANOLA_NOTE_LOOKUP_CONCURRENCY,
  GRANOLA_NOTE_LOOKUP_PAGE_LIMIT,
  GRANOLA_NOTE_PAGE_SIZE,
  GRANOLA_NOTE_WEB_URL_PREFIX,
  GRANOLA_TRANSCRIPT_PAGE_LIMIT,
  GRANOLA_TRANSCRIPT_PAGE_SIZE,
} from "#services/granola/constants";
import { granolaGet, granolaStatusFailure } from "#services/granola/request";
import {
  GranolaFoldersPageSchema,
  GranolaNoteSchema,
  GranolaNotesPageSchema,
  GranolaTranscriptPageSchema,
} from "#services/granola/schema";

const TRANSCRIPT_TOO_LARGE_STATUS = 413;

const NOTE_ENDPOINT = "GET /v1/notes/{note_id}";

export interface GranolaNoteOptions {
  readonly apiKey: Redacted.Redacted<string>;
  readonly noteId: string;
  readonly withTranscript?: boolean;
}

export interface FindGranolaNoteByDocumentOptions {
  readonly apiKey: Redacted.Redacted<string>;
  readonly documentId: string;
}

export interface ListGranolaNotesOptions {
  readonly apiKey: Redacted.Redacted<string>;
  readonly createdAfter?: string;
  readonly createdBefore?: string;
  readonly cursor?: string;
  readonly folderId?: string;
  readonly pageSize?: number;
  readonly updatedAfter?: string;
}

interface GranolaPage<A> {
  readonly cursor: string | null;
  readonly hasMore: boolean;
  readonly items: ReadonlyArray<A>;
}

interface ReadPagesOptions<A, E, R> {
  readonly pageLimit: number;
  readonly readPage: (cursor: Option.Option<string>) => Effect.Effect<GranolaPage<A>, E, R>;
}

const readPages = <A, E, R>({ pageLimit, readPage }: ReadPagesOptions<A, E, R>) =>
  Effect.iterate(
    { items: Array.empty<A>(), cursor: Option.none<string>(), pages: 0 },
    {
      while: (state) =>
        state.pages === 0 || (Option.isSome(state.cursor) && state.pages < pageLimit),
      body: (state) =>
        readPage(state.cursor).pipe(
          Effect.map((page) => ({
            items: Array.appendAll(state.items, page.items),
            cursor: page.hasMore ? Option.fromNullable(page.cursor) : Option.none<string>(),
            pages: state.pages + 1,
          })),
        ),
    },
  ).pipe(Effect.map((state) => state.items));

export const granolaReads = ({ decode, execute, json }: GranolaRequests) => {
  const listNotes = Effect.fn("granola.client.listNotes")(
    ({
      apiKey,
      createdAfter,
      createdBefore,
      cursor,
      folderId,
      pageSize,
      updatedAfter,
    }: ListGranolaNotesOptions) =>
      json(
        GranolaNotesPageSchema,
        200,
      )({
        apiKey,
        endpoint: "GET /v1/notes",
        request: granolaGet("/notes", {
          page_size: pageSize ?? GRANOLA_NOTE_PAGE_SIZE,
          cursor,
          folder_id: folderId,
          created_after: createdAfter,
          created_before: createdBefore,
          updated_after: updatedAfter,
        }),
      }),
  );

  const getTranscript = Effect.fn("granola.client.getTranscript")(
    ({ apiKey, noteId }: GranolaNoteOptions) =>
      readPages({
        pageLimit: GRANOLA_TRANSCRIPT_PAGE_LIMIT,
        readPage: (cursor) =>
          json(
            GranolaTranscriptPageSchema,
            200,
          )({
            apiKey,
            endpoint: "GET /v1/notes/{note_id}/transcript",
            request: granolaGet(`/notes/${noteId}/transcript`, {
              page_size: GRANOLA_TRANSCRIPT_PAGE_SIZE,
              cursor: Option.getOrUndefined(cursor),
            }),
          }).pipe(
            Effect.map((page) => ({
              cursor: page.cursor,
              hasMore: page.hasMore,
              items: page.transcript,
            })),
          ),
      }),
  );

  const readNote = ({ apiKey, noteId }: GranolaNoteOptions) =>
    json(
      GranolaNoteSchema,
      200,
    )({
      apiKey,
      endpoint: NOTE_ENDPOINT,
      request: granolaGet(`/notes/${noteId}`, {}),
    });

  const getNote = Effect.fn("granola.client.getNote")(function* ({
    apiKey,
    noteId,
    withTranscript = true,
  }: GranolaNoteOptions) {
    if (!withTranscript) {
      const note = yield* readNote({ apiKey, noteId });

      return { note, transcript: note.transcript ?? Array.empty<GranolaTranscriptItem>() };
    }

    const inline = yield* execute({
      apiKey,
      endpoint: NOTE_ENDPOINT,
      request: granolaGet(`/notes/${noteId}`, { include: "transcript" }),
    });

    if (inline.status !== TRANSCRIPT_TOO_LARGE_STATUS) {
      const note = yield* inline.status === 200
        ? decode(GranolaNoteSchema, NOTE_ENDPOINT, inline)
        : Effect.fail<GranolaError>(granolaStatusFailure(NOTE_ENDPOINT, inline.status));

      return { note, transcript: note.transcript ?? Array.empty<GranolaTranscriptItem>() };
    }

    const note = yield* readNote({ apiKey, noteId });
    const transcript = yield* getTranscript({ apiKey, noteId });

    return { note, transcript };
  });

  const documentIndex = Ref.unsafeMake(HashMap.empty<string, string>());

  const documentIdOf = (note: GranolaNote) =>
    pipe(
      Option.fromNullable(note.web_url),
      Option.filter((url) => url.startsWith(GRANOLA_NOTE_WEB_URL_PREFIX)),
      Option.map((url) => url.slice(GRANOLA_NOTE_WEB_URL_PREFIX.length)),
    );

  const rememberNotes = (notes: ReadonlyArray<GranolaNote>) =>
    Ref.update(documentIndex, (index) =>
      Array.reduce(notes, index, (acc, note) =>
        Option.match(documentIdOf(note), {
          onNone: () => acc,
          onSome: (documentId) => HashMap.set(acc, documentId, note.id),
        }),
      ),
    );

  const indexedNote = Effect.fn("granola.client.indexedNote")(function* ({
    apiKey,
    documentId,
  }: FindGranolaNoteByDocumentOptions) {
    const noteId = HashMap.get(yield* Ref.get(documentIndex), documentId);

    if (Option.isNone(noteId)) return Option.none<GranolaNote>();

    const current = yield* readNote({ apiKey, noteId: noteId.value }).pipe(
      Effect.map(Option.liftPredicate((note) => Option.contains(documentIdOf(note), documentId))),
      Effect.catchTag("GranolaNotFoundError", () => Effect.succeed(Option.none<GranolaNote>())),
    );

    if (Option.isNone(current)) yield* Ref.update(documentIndex, HashMap.remove(documentId));

    return current;
  });

  const walkForDocument = ({ apiKey, documentId }: FindGranolaNoteByDocumentOptions) =>
    Effect.iterate(
      { cursor: Option.none<string>(), found: Option.none<GranolaNote>(), pages: 0 },
      {
        while: (state) =>
          Option.isNone(state.found) &&
          (state.pages === 0 ||
            (Option.isSome(state.cursor) && state.pages < GRANOLA_NOTE_LOOKUP_PAGE_LIMIT)),
        body: (state) =>
          listNotes({ apiKey, cursor: Option.getOrUndefined(state.cursor) }).pipe(
            Effect.flatMap((page) =>
              Effect.forEach(page.notes, (note) => readNote({ apiKey, noteId: note.id }), {
                concurrency: GRANOLA_NOTE_LOOKUP_CONCURRENCY,
              }).pipe(
                Effect.tap(rememberNotes),
                Effect.map((notes) => ({
                  cursor: page.hasMore ? Option.fromNullable(page.cursor) : Option.none<string>(),
                  found: Array.findFirst(notes, (note) =>
                    Option.contains(documentIdOf(note), documentId),
                  ),
                  pages: state.pages + 1,
                })),
              ),
            ),
          ),
      },
    ).pipe(Effect.map((state) => state.found));

  const findNoteByDocumentId = Effect.fn("granola.client.findNoteByDocumentId")(function* (
    options: FindGranolaNoteByDocumentOptions,
  ) {
    const indexed = yield* indexedNote(options);

    return Option.isSome(indexed) ? indexed : yield* walkForDocument(options);
  });

  const listFolders = Effect.fn("granola.client.listFolders")((apiKey: Redacted.Redacted<string>) =>
    readPages({
      pageLimit: GRANOLA_FOLDER_PAGE_LIMIT,
      readPage: (cursor) =>
        json(
          GranolaFoldersPageSchema,
          200,
        )({
          apiKey,
          endpoint: "GET /v1/folders",
          request: granolaGet("/folders", {
            page_size: GRANOLA_FOLDER_PAGE_SIZE,
            cursor: Option.getOrUndefined(cursor),
          }),
        }).pipe(
          Effect.map((page) => ({
            cursor: page.cursor,
            hasMore: page.hasMore,
            items: page.folders,
          })),
        ),
    }),
  );

  const verifyApiKey = Effect.fn("granola.client.verifyApiKey")(
    (apiKey: Redacted.Redacted<string>) => listNotes({ apiKey, pageSize: 1 }).pipe(Effect.asVoid),
  );

  return {
    findNoteByDocumentId,
    getNote,
    listFolders,
    listNotes,
    verifyApiKey,
  } as const;
};

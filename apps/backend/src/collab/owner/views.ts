import type { Projection, Signature } from "@reintersect/story-doc";
import type { Node, Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { LENS_VERSION, reconcile } from "@reintersect/story-doc";
import { Either, HashMap, Option } from "effect";
import { LENS_ORIGIN, LOAD_ORIGIN } from "#collab/host/origins";
import {
  type ClientMutableViewDoc,
  type OwnerStory,
  type OwnerView,
  type PersistedView,
  projectView,
  RegisterViewResult,
  type ViewRegistration,
  withView,
} from "#collab/owner/state";
import { readFragment, writeFragment } from "#collab/owner/yjs";

interface RegisterViewOptions {
  readonly story: OwnerStory;
  readonly room: string;
  readonly epoch: number;
  readonly signature: Signature;
  readonly ydoc: ClientMutableViewDoc;
  readonly persisted: Option.Option<PersistedView>;
}

interface ReprojectViewOptions {
  readonly view: OwnerView;
  readonly projection: Projection;
  readonly core: Node;
  readonly coreSeq: number;
}

interface ReconcileViewOptions extends ReprojectViewOptions {
  readonly schema: ProseMirrorSchema;
  readonly base: Node;
  readonly next: Node;
}

interface RegisteredOptions {
  readonly story: OwnerStory;
  readonly view: OwnerView;
  readonly registration: ViewRegistration;
  readonly dropped: number;
}

interface ResumeOptions {
  readonly story: OwnerStory;
  readonly view: OwnerView;
  readonly base: Node;
  readonly next: Node;
}

export const reprojectView = ({ view, projection, core, coreSeq }: ReprojectViewOptions) => {
  writeFragment({ doc: view.ydoc, node: projection.doc });

  return {
    ...view,
    projection,
    projectedFrom: core,
    dirty: false,
    failures: 0,
    lastCoreSeq: coreSeq,
    heldBase: Option.none<Node>(),
  };
};

export const reconcileView = ({
  view,
  projection,
  core,
  coreSeq,
  schema,
  base,
  next,
}: ReconcileViewOptions) => {
  const { merged, dropped, rejected } = reconcile({ base, next, current: projection.doc, schema });

  return Option.match(rejected, {
    onSome: (reason) => Either.left(reason),
    onNone: () => {
      writeFragment({ doc: view.ydoc, node: merged });

      return Either.right({
        view: {
          ...view,
          projection,
          projectedFrom: core,
          dirty: !merged.eq(projection.doc),
          failures: 0,
          lastCoreSeq: coreSeq,
          heldBase: Option.none<Node>(),
        },
        dropped,
      });
    },
  });
};

const registered = ({ story, view, registration, dropped }: RegisteredOptions) =>
  RegisterViewResult.Registered({ story: withView(story, view), registration, dropped });

const initialise = ({ story, view, registration }: Omit<RegisteredOptions, "dropped">) => {
  writeFragment({ doc: view.ydoc, node: view.projection.doc });

  return registered({ story, view, registration, dropped: 0 });
};

const resume = ({ story, view, base, next }: ResumeOptions) => {
  const current = { view, projection: view.projection, core: story.core, coreSeq: story.coreSeq };

  if (base.eq(view.projection.doc)) {
    return registered({
      story,
      view: { ...view, dirty: !next.eq(base) },
      registration: "resumed",
      dropped: 0,
    });
  }

  if (next.eq(base)) {
    return registered({
      story,
      view: reprojectView(current),
      registration: "caughtUp",
      dropped: 0,
    });
  }

  return Either.match(reconcileView({ ...current, schema: story.schema, base, next }), {
    onLeft: () =>
      registered({
        story,
        view: { ...view, dirty: false, heldBase: Option.some(base) },
        registration: "held",
        dropped: 0,
      }),
    onRight: (reconciled) =>
      registered({
        story,
        view: reconciled.view,
        registration: "reconciled",
        dropped: reconciled.dropped,
      }),
  });
};

export const registerView = ({
  story,
  room,
  epoch,
  signature,
  ydoc,
  persisted,
}: RegisterViewOptions) => {
  if (Option.exists(persisted, ({ lensVersion }) => lensVersion !== LENS_VERSION)) {
    return RegisterViewResult.NeedsNewEpoch();
  }

  return Either.match(projectView({ story, core: story.core, signature }), {
    onLeft: ({ reason }) => RegisterViewResult.LeakRefused({ reason }),
    onRight: (projection) => {
      const view = {
        room,
        epoch,
        signature,
        ydoc,
        projection,
        projectedFrom: story.core,
        dirty: false,
        failures: 0,
        lastCoreSeq: story.coreSeq,
        heldBase: Option.none<Node>(),
      };

      return Option.match(persisted, {
        onNone: () => initialise({ story, view, registration: "initialised" }),
        onSome: ({ base }) =>
          Either.match(readFragment({ doc: ydoc, schema: story.schema }), {
            onLeft: ({ reason }) =>
              reason === "empty"
                ? initialise({ story, view, registration: "replaced" })
                : registered({
                    story,
                    view: { ...view, heldBase: Option.some(base) },
                    registration: "held",
                    dropped: 0,
                  }),
            onRight: (next) => resume({ story, view, base, next }),
          }),
      });
    },
  });
};

export const unregisterView = (story: OwnerStory, sigHash: string) => ({
  ...story,
  views: HashMap.remove(story.views, sigHash),
});

export const markViewDirty = (story: OwnerStory, sigHash: string) => ({
  ...story,
  views: HashMap.modify(story.views, sigHash, (view) => ({ ...view, dirty: true })),
});

const dirtiesView = (origin: unknown) => origin !== LENS_ORIGIN && origin !== LOAD_ORIGIN;

export const viewDirtyMarker = (signal: () => void) => (_update: Uint8Array, origin: unknown) => {
  if (dirtiesView(origin)) signal();
};

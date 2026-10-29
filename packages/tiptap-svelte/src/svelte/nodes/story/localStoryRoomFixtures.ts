import type { Editor, JSONContent } from "@tiptap/core";
import type { StoryAwarenessProvider } from "#svelte/editor/editorExtensions/story/types.ts";
import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import { STORY_FRAGMENT } from "@reintersect/tiptap/isomorphic/story/attrs";
import { getSchema } from "@tiptap/core";
import {
  absolutePositionToRelativePosition,
  prosemirrorJSONToYXmlFragment,
  ySyncPluginKey,
} from "@tiptap/y-tiptap";
import { Array } from "effect";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";

interface AwarenessChange {
  readonly added: ReadonlyArray<number>;
  readonly updated: ReadonlyArray<number>;
  readonly removed: ReadonlyArray<number>;
}

interface LocalStoryRoomOptions {
  readonly content: JSONContent;
  readonly connected: boolean;
}

interface ScriptPresenceOptions {
  readonly editor: Editor;
  readonly room: LocalStoryRoom;
}

export interface LocalStoryPeer {
  readonly document: Y.Doc;
  readonly provider: StoryAwarenessProvider;
}

export interface LocalStoryRoom {
  readonly left: LocalStoryPeer;
  readonly right: LocalStoryPeer;
  readonly scripted: {
    readonly katherine: Awareness;
    readonly hedy: Awareness;
    readonly agent: Awareness;
  };
  readonly destroy: () => void;
}

export const STORY_FIXTURE_AGENT_SENTENCE =
  "Reintersect is adding the beta feedback from the support channel to this story.";

const RELAY_ORIGIN = Symbol("localStoryRoom");

const AGENT_STEP_MS = 90;

const AGENT_PAUSE_STEPS = 40;

const relayDocument = (from: Y.Doc, to: Y.Doc) => {
  const forward = (update: Uint8Array, origin: unknown) => {
    if (origin !== RELAY_ORIGIN) Y.applyUpdate(to, update, RELAY_ORIGIN);
  };

  from.on("update", forward);

  return () => from.off("update", forward);
};

const relayAwareness = (from: Awareness, to: Awareness) => {
  const forward = ({ added, updated, removed }: AwarenessChange, origin: unknown) => {
    if (origin === RELAY_ORIGIN) return;

    applyAwarenessUpdate(
      to,
      encodeAwarenessUpdate(from, [...added, ...updated, ...removed]),
      RELAY_ORIGIN,
    );
  };

  from.on("update", forward);

  return () => from.off("update", forward);
};

const peerOf = (document: Y.Doc) => ({
  document,
  provider: { awareness: new Awareness(document), on: () => undefined, off: () => undefined },
});

export const createLocalStoryRoom = ({ content, connected }: LocalStoryRoomOptions) => {
  const left = peerOf(new Y.Doc());
  const right = peerOf(new Y.Doc());
  const scripted = {
    katherine: new Awareness(new Y.Doc()),
    hedy: new Awareness(new Y.Doc()),
    agent: new Awareness(new Y.Doc()),
  };
  const peers = [left.provider.awareness, right.provider.awareness];

  prosemirrorJSONToYXmlFragment(
    getSchema(getBaseExtensions({ type: "story" })),
    content,
    left.document.getXmlFragment(STORY_FRAGMENT),
  );
  Y.applyUpdate(right.document, Y.encodeStateAsUpdate(left.document));

  const relays = connected
    ? [
        relayDocument(left.document, right.document),
        relayDocument(right.document, left.document),
        relayAwareness(left.provider.awareness, right.provider.awareness),
        relayAwareness(right.provider.awareness, left.provider.awareness),
        ...Array.flatMap(Object.values(scripted), (awareness) =>
          Array.map(peers, (peer) => relayAwareness(awareness, peer)),
        ),
      ]
    : [];

  return {
    left,
    right,
    scripted,
    destroy: () => {
      for (const stop of relays) stop();
      for (const awareness of [...peers, ...Object.values(scripted)]) awareness.destroy();
      left.document.destroy();
      right.document.destroy();
    },
  } satisfies LocalStoryRoom;
};

export const STORY_FIXTURE_AVATAR_URL =
  "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&h=150&fit=crop&crop=face";

export const cursorFor =
  (editor: Editor) =>
  (anchor: number, head = anchor) => {
    const { type, binding } = ySyncPluginKey.getState(editor.state);

    return {
      anchor: absolutePositionToRelativePosition(anchor, type, binding.mapping),
      head: absolutePositionToRelativePosition(head, type, binding.mapping),
    };
  };

export const isBound = (editor: Editor) =>
  (ySyncPluginKey.getState(editor.state)?.binding?.mapping.size ?? 0) > 0;

const placeMembers = ({ editor, room }: ScriptPresenceOptions) => {
  const cursor = cursorFor(editor);
  const { doc } = editor.state;
  const titleSize = doc.firstChild?.content.size ?? 0;
  const bodyStart = (doc.firstChild?.nodeSize ?? 0) + (doc.maybeChild(1)?.nodeSize ?? 0) + 1;

  room.scripted.katherine.setLocalState({
    user: {
      kind: "member",
      memberId: "member-katherine",
      name: "Katherine Johnson",
      avatarUrl: STORY_FIXTURE_AVATAR_URL,
    },
    cursor: cursor(1 + Math.min(6, titleSize)),
  });
  room.scripted.hedy.setLocalState({
    user: { kind: "member", memberId: "member-hedy", name: "Hedy Lamarr" },
    cursor: cursor(bodyStart + 4, bodyStart + 22),
  });
};

const agentStep = ({ editor, room }: ScriptPresenceOptions, step: number) => {
  const { doc } = editor.state;
  const end = doc.content.size - 1;
  const typed = doc.lastChild?.textContent.length ?? 0;
  const next = STORY_FIXTURE_AGENT_SENTENCE[typed];

  if (typed > step + 1) {
    editor.view.dispatch(editor.state.tr.delete(end - typed, end));
    return;
  }

  if (typed <= step && next !== undefined) {
    editor.view.dispatch(editor.state.tr.insertText(next, end));
    room.scripted.agent.setLocalState({
      user: { kind: "agent", writing: true },
      cursor: cursorFor(editor)(editor.state.doc.content.size - 1),
    });
    return;
  }

  if (step >= STORY_FIXTURE_AGENT_SENTENCE.length) {
    room.scripted.agent.setLocalState({ user: { kind: "agent", writing: false }, cursor: null });
  }
};

export const scriptStoryPresence = (options: ScriptPresenceOptions) => {
  const startedAt = performance.now();
  const cycle = STORY_FIXTURE_AGENT_SENTENCE.length + AGENT_PAUSE_STEPS;
  const placed = { members: false };
  const timer = setInterval(() => {
    if (!isBound(options.editor)) return;
    if (!placed.members) {
      placed.members = true;
      placeMembers(options);
      options.editor.commands.insertContentAt(options.editor.state.doc.content.size, {
        type: "paragraph",
      });
    }

    agentStep(options, Math.floor((performance.now() - startedAt) / AGENT_STEP_MS) % cycle);
  }, AGENT_STEP_MS);

  return () => clearInterval(timer);
};

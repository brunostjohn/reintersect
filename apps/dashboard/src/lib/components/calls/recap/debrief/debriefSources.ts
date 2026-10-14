import type {
  DebriefCallInput,
  DebriefMemoryInput,
  DebriefPostInput,
  DebriefProvenanceInput,
  DebriefSource,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { conversationPath, replyPath } from "@reintersect/effect/schema";
import { Option, pipe } from "effect";
import { conversationRowTitle } from "$lib/conversationTitle";
import { callRecapSegmentHref, callSourceLabel } from "$lib/memory/callSource";

const DEBRIEF_DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export const formatDebriefDate = (at: number | Date) => DEBRIEF_DATE.format(at);

const postHref = (post: DebriefPostInput, reply: DebriefProvenanceInput["reply"]) =>
  pipe(
    Option.fromNullable(post.team),
    Option.map(({ slug }) =>
      reply === undefined
        ? conversationPath({ postId: post.id, teamSlug: slug })
        : replyPath({
            postId: post.id,
            teamSlug: slug,
            replyId: reply.id,
            parentReplyId: reply.repliesToId,
          }),
    ),
    Option.getOrNull,
  );

const callHref = (call: DebriefCallInput, seq: number | null) =>
  pipe(
    Option.all({
      team: Option.fromNullable(call.post?.team),
      postId: Option.fromNullable(call.postId),
    }),
    Option.map(({ team: { slug }, postId }) =>
      callRecapSegmentHref({
        callId: call.id,
        postId,
        seq,
        source: "citation",
        teamSlug: slug,
      }),
    ),
    Option.getOrNull,
  );

const postTitle = (post: DebriefPostInput | undefined) =>
  Option.getOrNull(conversationRowTitle(post));

const callSource = (provenance: DebriefProvenanceInput) =>
  Option.map(Option.fromNullable(provenance.call), (call): DebriefSource => {
    const own = call.title?.trim() || null;
    const conversationTitle = postTitle(call.post);
    const title = own ?? conversationTitle ?? m.calls_recap_source_untitled();

    return {
      key: `call:${call.id}`,
      kind: "call",
      label: m.calls_recap_debrief_from_source({
        date: formatDebriefDate(call.startedAt ?? provenance.observedAt),
        title,
      }),
      description: callSourceLabel({
        title: own,
        conversationTitle,
        offsetMs: provenance.callSegmentStartMs,
      }),
      title,
      href: callHref(call, provenance.callSegmentSeq),
    };
  });

const postSource = (provenance: DebriefProvenanceInput) =>
  Option.map(Option.fromNullable(provenance.post), (post): DebriefSource => {
    const title = postTitle(post) ?? m.common_labels_untitled_conversation();
    const decided = provenance.decisionId !== null;
    const decision = m.calls_recap_debrief_source_decision({ title });

    return {
      key: decided ? `decision:${provenance.decisionId}` : `post:${post.id}`,
      kind: decided ? "decision" : "conversation",
      label: decided
        ? decision
        : m.calls_recap_debrief_from_source({
            date: formatDebriefDate(provenance.observedAt),
            title,
          }),
      description: decided ? decision : m.calls_recap_debrief_source_conversation({ title }),
      title,
      href: postHref(post, decided ? undefined : provenance.reply),
    };
  });

const hostOf = (url: string) =>
  Option.liftThrowable(() => new URL(url).hostname)().pipe(Option.filter((host) => host !== ""));

const connectorSource = (provenance: DebriefProvenanceInput) =>
  pipe(
    Option.fromNullable(provenance.connectorResource),
    Option.filter(({ syncedAt }) => syncedAt !== null),
    Option.map(
      ({ title, url }): DebriefSource => ({
        key: `connector:${url}`,
        kind: "connector",
        label: title,
        description: title,
        title,
        href: url,
      }),
    ),
    Option.orElse(() =>
      pipe(
        Option.fromNullable(provenance.externalUrl),
        Option.flatMap((url) =>
          Option.map(
            hostOf(url),
            (host): DebriefSource => ({
              key: `connector:${url}`,
              kind: "connector",
              label: host,
              description: host,
              title: host,
              href: url,
            }),
          ),
        ),
      ),
    ),
  );

const rememberedSource = (memoryId: string, at: number): DebriefSource => {
  const label = m.calls_recap_debrief_source_remembered({ date: formatDebriefDate(at) });

  return {
    key: `memory:${memoryId}`,
    kind: "memory",
    label,
    description: label,
    title: null,
    href: null,
  };
};

export const debriefSource = ({ id, createdAt, provenance }: DebriefMemoryInput) =>
  Option.match(Option.fromNullable(provenance), {
    onNone: () => rememberedSource(id, createdAt),
    onSome: (source) =>
      pipe(
        callSource(source),
        Option.orElse(() => postSource(source)),
        Option.orElse(() => connectorSource(source)),
        Option.getOrElse(() => rememberedSource(id, source.observedAt)),
      ),
  });

export const isExternalSource = ({ kind }: DebriefSource) => kind === "connector";

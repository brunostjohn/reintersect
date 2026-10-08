import { CallsBlock } from "@/components/calls/CallsBlock";
import { usePost } from "@/components/posts/postContext";

export interface PostCallsSectionProps {
  revealCallId?: string;
  onRevealOffset?: (offsetY: number) => void;
}

export const PostCallsSection = ({ revealCallId, onRevealOffset }: PostCallsSectionProps) => {
  const { post } = usePost();

  if (!post.team) return null;

  return (
    <CallsBlock
      postId={post.id}
      teamId={post.teamId}
      teamSlug={post.team.slug}
      revealCallId={revealCallId}
      onRevealOffset={onRevealOffset}
    />
  );
};

import { withMcpAuth } from "better-auth/plugins";
import { auth } from "./auth";
import { createMcpHandler } from "mcp-handler";
import { dev } from "./dev";
import { db } from "./db";
import { convertToMarkdown } from "./markdownConvert";
import { JSONContent } from "@tiptap/core";

export const mcp = withMcpAuth(auth, (req, session) => {
  return createMcpHandler(
    (server) => {
      server.tool("recentConversations", "Get recent conversations", async () => {
        const { result: posts } = await db.teamMessageBoardPost.findMany({
          where: {
            team: {
              teamMembers: {
                some: {
                  member: {
                    userId: session.userId,
                  },
                },
              },
            },
          },
          take: 20,
          include: {
            team: {
              select: {
                name: true,
                emoji: true,
                org: true,
              },
            },
            author: {
              include: {
                user: true,
              },
            },
          },
        });

        const postsMapped = posts.map((post) => {
          const contentMarkdown = convertToMarkdown(post.content as JSONContent, "posts");
          const titleMarkdown = convertToMarkdown(post.title as JSONContent, "title");

          return {
            id: post.id,
            title: titleMarkdown,
            content: contentMarkdown,
            author: `${post.author.user.firstName} ${post.author.user.lastName}`,
            workspace: post.team.org.name,
            circle: `${post.team.emoji} ${post.team.name}`,
          };
        });

        return {
          content: postsMapped.map((post) => ({
            type: "text",
            text: `Title: ${post.title}\nContent: ${post.content}\nAuthor: ${post.author}\nWorkspace: ${post.workspace}\nCircle: ${post.circle}`,
          })),
        };
      });
    },
    {
      capabilities: {
        tools: {
          recentConversations: {
            description: "Get recent conversations",
          },
        },
      },
    },
    {
      verboseLogs: dev,
      maxDuration: 60,
      basePath: "/",
    },
  )(req);
});

export { mcp as GET, mcp as POST, mcp as DELETE };

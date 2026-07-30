// TODO: When MCP becomes relevant

// import type { JSONContent } from "@tiptap/core";
// import { dev } from "@reintersect/effect/utils";
// import { convertToMarkdown } from "@reintersect/tiptap/utils";
// import { withMcpAuth } from "better-auth/plugins";
// import { createMcpHandler } from "mcp-handler";
// import { auth } from "#auth/index";
// import { db } from "#db";

// export const mcp = withMcpAuth(auth, (req, session) =>
//   createMcpHandler(
//     (server) => {
//       server.registerTool(
//         "recentConversations",
//         { description: "Get recent conversations" },
//         async () => {
//           const { result: posts } = await db.teamMessageBoardPost.findMany({
//             where: {
//               team: {
//                 teamMembers: {
//                   some: {
//                     member: {
//                       userId: session.userId,
//                     },
//                   },
//                 },
//               },
//             },
//             take: 20,
//             include: {
//               team: {
//                 select: {
//                   name: true,
//                   emoji: true,
//                   org: true,
//                 },
//               },
//               author: {
//                 include: {
//                   user: true,
//                 },
//               },
//             },
//           });

//           const postsMapped = posts.map((post) => {
//             const contentMarkdown = convertToMarkdown("posts", post.content as JSONContent);
//             const titleMarkdown = convertToMarkdown("title", post.title as JSONContent);

//             return {
//               id: post.id,
//               title: titleMarkdown,
//               content: contentMarkdown,
//               author: `${post.author.user.firstName} ${post.author.user.lastName}`,
//               workspace: post.team.org.name,
//               circle: `${post.team.emoji} ${post.team.name}`,
//             };
//           });

//           return {
//             content: postsMapped.map((post) => ({
//               type: "text",
//               text: `Title: ${post.title}\nContent: ${post.content}\nAuthor: ${post.author}\nWorkspace: ${post.workspace}\nCircle: ${post.circle}`,
//             })),
//           };
//         },
//       );
//     },
//     {
//       capabilities: {
//         tools: {
//           recentConversations: {
//             description: "Get recent conversations",
//           },
//         },
//       },
//     },
//     {
//       verboseLogs: dev,
//       maxDuration: 60,
//       basePath: "/",
//     },
//   )(req),
// );

// export { mcp as GET, mcp as POST, mcp as DELETE };

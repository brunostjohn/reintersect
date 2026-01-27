// import { error, json } from "@sveltejs/kit";
// import { z } from "zod";
// import { AUDIENCE_ID, resend } from "$lib";

// const schema = z.object({
//   email: z.string().email(),
// });

// export const POST = async ({ request }) => {
//   const req = await request.json();

//   const { email } = schema.parse(req);

//   const { error: contactError } = await resend.contacts.create({
//     email,
//     audienceId: AUDIENCE_ID,
//     unsubscribed: false,
//   });

//   if (contactError) {
//     return error(500, { message: "Failed to add to waitlist" });
//   }

//   return json({ message: "Contact created" });
// };

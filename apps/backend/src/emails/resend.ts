import { Resend } from "resend";
import { Resource } from "sst";

export const resend = new Resend(Resource.RESEND_API_KEY.value);

import { dev } from "$app/environment";

export const API_URL = dev ? "http://10.1.9.15:3000" : "https://api.reintersect.com";

export const DASHBOARD_URL = dev ? "http://10.1.9.15:5173" : "https://app.reintersect.com";

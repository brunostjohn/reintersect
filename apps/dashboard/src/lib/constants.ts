import { dev } from "$app/environment";

export const API_URL = dev ? "http://localhost:3000" : "https://api.reintersect.com";

export const DASHBOARD_URL = dev ? "http://localhost:5173" : "https://app.reintersect.com";

export const ZERO_URL = dev ? "http://localhost:4848" : "";

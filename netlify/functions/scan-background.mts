import type { Config } from "@netlify/functions";
import { runScanJob } from "../lib/scan.mts";

/**
 * Netlify Background Function. Netlify returns 202 to the browser immediately and lets this handler
 * keep running (up to 15 minutes) while it analyses conversations and refreshes Pain Radar.
 * Progress is persisted to the scan_jobs table so the UI can poll /api/pain-radar/scan.
 */
export default async (req: Request): Promise<void> => {
  await runScanJob(req);
};

// Background mode is enabled by the documented `-background` filename suffix.
export const config: Config = {
  path: "/jobs/scan",
};

import type { Config } from "@netlify/functions";
import { runEmailSyncJob } from "../lib/email-sync-job.mts";

/**
 * Netlify Background Function: imports recent Gmail messages after a client connects a mailbox
 * (and for the "Sync now" button). Background mode is enabled by the `-background` filename suffix.
 */
export default async (req: Request): Promise<void> => {
  await runEmailSyncJob(req);
};

export const config: Config = {
  path: "/jobs/email-sync",
};

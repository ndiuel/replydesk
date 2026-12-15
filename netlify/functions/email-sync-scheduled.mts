import type { Config } from "@netlify/functions";
import { syncAllGmailChannels } from "../lib/gmail.mts";

/**
 * Netlify Scheduled Function — every 5 minutes on the published deploy.
 * Keeps all connected Gmail mailboxes in sync by importing new inbox messages over IMAP.
 * Imports are deduplicated by RFC Message-ID, so the task is safe to re-run.
 */
export default async (): Promise<void> => {
  const started = Date.now();
  const result = await syncAllGmailChannels(6);
  console.log(`[replydesk] scheduled Gmail sync finished in ${Date.now() - started}ms`, result);
};

export const config: Config = {
  schedule: "*/5 * * * *",
};

import type { Config } from "@netlify/functions";
import { handleApi } from "../lib/router.mts";

export default async (req: Request): Promise<Response> => {
  return handleApi(req);
};

export const config: Config = {
  path: "/api/*",
};

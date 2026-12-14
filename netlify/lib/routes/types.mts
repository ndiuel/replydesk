export interface RouteInput {
  req: Request;
  url: URL;
  method: string;
  path: string;
  seg: string[];
  origin: string;
}

export type RouteHandler = (input: RouteInput) => Promise<Response | null>;

import { Request, Response } from "@elements/app";
import { currentViewer } from "#app/shared/viewer";
import html from "./template";

/* The company's home page, open to anyone. */
export default function route(req: Request, res: Response) {
  return new html({
    viewer: currentViewer(),
  });
}

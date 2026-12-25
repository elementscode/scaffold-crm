import { Request, Response } from "@elements/app";
import { BUSINESS } from "#app/shared/routes";
import { currentViewer } from "#app/shared/viewer";
import html from "./template";

export default function route(req: Request, res: Response, err: any) {
  return new html({
    home: currentViewer().sales ? BUSINESS : "/",
  });
}

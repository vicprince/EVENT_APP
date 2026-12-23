import { Response, Request} from "express";
const express = require("express");
const { forms } = require("../config/forms");
const { ensureAuth, ensureCreator, redirectIfAuthed } = require("../middleware/ensure-auth");
const pagesRouter = express.Router();



// Public pages
pagesRouter.get("/", (req:Request, res:Response):void => {
  res.render("landing", { user: req.user });
});

pagesRouter.get("/signup", redirectIfAuthed, (_req:Request, res:Response): void => {
  res.render("signup", { form: forms.signup, error: null });
});

pagesRouter.get("/login", redirectIfAuthed, (req:Request, res:Response) => {
  res.render("login", {
    form: forms.login,
    error: null,
    notice: req.query.reset ? "Password changed. Log in with your new password." : null,
  });
});

pagesRouter.get("/reset-password", (_req:Request, res:Response) => {
  res.render("reset-password", { form: forms.reset, error: null });
});

// Signed-in pages (sidebar layout)
pagesRouter.get("/dashboard", ensureAuth, (req:Request, res:Response) => {
  res.render("dashboard", { user: req.user });
});

pagesRouter.get("/events", ensureAuth, (req:Request, res:Response) => {
  res.render("events", { user: req.user });
});

pagesRouter.get("/tickets", ensureAuth, (req:Request, res:Response) => {
  res.render("tickets", { user: req.user });
});

pagesRouter.get("/payments", ensureAuth, (req:Request, res:Response) => {
  res.render("payments", { user: req.user });
});
pagesRouter.get("/scan", ensureAuth, ensureCreator, (req: Request, res: Response) => {
  res.render("scan", { user: req.user });
});

module.exports = { pagesRouter };

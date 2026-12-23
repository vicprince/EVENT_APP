"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express = require("express");
const { forms } = require("../config/forms");
const { ensureAuth, ensureCreator, redirectIfAuthed } = require("../middleware/ensure-auth");
const pagesRouter = express.Router();
pagesRouter.get("/", (req, res) => {
    res.render("landing", { user: req.user });
});
pagesRouter.get("/signup", redirectIfAuthed, (_req, res) => {
    res.render("signup", { form: forms.signup, error: null });
});
pagesRouter.get("/login", redirectIfAuthed, (req, res) => {
    res.render("login", {
        form: forms.login,
        error: null,
        notice: req.query.reset ? "Password changed. Log in with your new password." : null,
    });
});
pagesRouter.get("/reset-password", (_req, res) => {
    res.render("reset-password", { form: forms.reset, error: null });
});
pagesRouter.get("/dashboard", ensureAuth, (req, res) => {
    res.render("dashboard", { user: req.user });
});
pagesRouter.get("/events", ensureAuth, (req, res) => {
    res.render("events", { user: req.user });
});
pagesRouter.get("/tickets", ensureAuth, (req, res) => {
    res.render("tickets", { user: req.user });
});
pagesRouter.get("/payments", ensureAuth, (req, res) => {
    res.render("payments", { user: req.user });
});
pagesRouter.get("/scan", ensureAuth, ensureCreator, (req, res) => {
    res.render("scan", { user: req.user });
});
module.exports = { pagesRouter };
//# sourceMappingURL=pages.route.js.map
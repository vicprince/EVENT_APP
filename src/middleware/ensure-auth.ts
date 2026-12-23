import { Request, Response, NextFunction } from "express";

// Protects the dashboard pages. Uses the Passport session set by login/signup.
// fetch callers (Accept: application/json) get a 401 JSON instead of a redirect,
// so the frontend can react to an expired session.

function ensureAuth(req: Request, res: Response, next: NextFunction): void {
  if (req.isAuthenticated && req.isAuthenticated()) {
    // Stops the back button from showing a cached page after sign out.
    res.set("Cache-Control", "no-store");
    return next();
  }
  if (req.accepts(["html", "json"]) === "json") {
    res.status(401).json({ success: false, message: "Session expired. Please log in again." });
    return;
  }
  return res.redirect("/login");
}

// Must run after ensureAuth. Pages bounce non-creators to the dashboard; fetch callers get 403 JSON.
// Event ownership is NOT decided here: that is enforced in the service, per request.
function ensureCreator(req: Request, res: Response, next: NextFunction): void {
  if (req.user?.role === "creator") {
    return next();
  }
  if (req.accepts(["html", "json"]) === "json") {
    res.status(403).json({ success: false, message: "Only event creators can do this." });
    return;
  }
  return res.redirect("/dashboard");
}

function redirectIfAuthed(req: Request, res: Response, next: NextFunction): void {
  if (req.isAuthenticated && req.isAuthenticated()) {
    return res.redirect("/dashboard");
  }
  return next();
}

module.exports = { ensureAuth, ensureCreator, redirectIfAuthed };
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
function ensureAuth(req, res, next) {
    if (req.isAuthenticated && req.isAuthenticated()) {
        res.set("Cache-Control", "no-store");
        return next();
    }
    if (req.accepts(["html", "json"]) === "json") {
        res.status(401).json({ success: false, message: "Session expired. Please log in again." });
        return;
    }
    return res.redirect("/login");
}
function ensureCreator(req, res, next) {
    if (req.user?.role === "creator") {
        return next();
    }
    if (req.accepts(["html", "json"]) === "json") {
        res.status(403).json({ success: false, message: "Only event creators can do this." });
        return;
    }
    return res.redirect("/dashboard");
}
function redirectIfAuthed(req, res, next) {
    if (req.isAuthenticated && req.isAuthenticated()) {
        return res.redirect("/dashboard");
    }
    return next();
}
module.exports = { ensureAuth, ensureCreator, redirectIfAuthed };
//# sourceMappingURL=ensure-auth.js.map
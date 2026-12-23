"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
function ensureAuth(req, res, next) {
    if (req.isAuthenticated && req.isAuthenticated()) {
        res.set("Cache-Control", "no-store");
        return next();
    }
    return res.redirect("/login");
}
function redirectIfAuthed(req, res, next) {
    if (req.isAuthenticated && req.isAuthenticated()) {
        return res.redirect("/dashboard");
    }
    return next();
}
module.exports = { ensureAuth, redirectIfAuthed };
//# sourceMappingURL=ensure-auth.js.map
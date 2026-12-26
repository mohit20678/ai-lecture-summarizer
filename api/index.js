// Vercel serverless entry point: wraps the same Express app used locally.
const app = require("../server/app");

module.exports = (req, res) => app(req, res);

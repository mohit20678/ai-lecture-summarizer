const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const mongoose = require("mongoose");
const app = require("./app");
const { connectDB } = require("./middleware/db");

const PORT = process.env.PORT || 5000;

connectDB();

mongoose.connection.on("disconnected", () => {
  console.warn("[db] MongoDB disconnected — reconnecting on next request");
});
mongoose.connection.on("reconnected", () => {
  console.log("[db] MongoDB reconnected");
});
mongoose.connection.on("error", (err) => {
  console.error("[db] MongoDB error:", err.message);
});

const server = app.listen(PORT, () => {
  console.log(`[api] Server running on http://localhost:${PORT}`);
  console.log("[api] GET /api/health for status");
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`[api] Port ${PORT} is already in use. Close the other server window.`);
    process.exit(1);
  }
  throw err;
});

process.on("unhandledRejection", (err) => console.error("Unhandled rejection:", err));

const path = require("path");

// Load server/.env relative to this file so local runs work from any folder.
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const passport = require("passport");

require("./config/passportConfig");
const { ensureDb } = require("./middleware/db");

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(passport.initialize());

// Status endpoints work even when the database is not connected.
app.get("/", (req, res) => {
  const states = ["disconnected", "connected", "connecting", "disconnecting"];
  res.json({
    status: "ok",
    message: "Lecture Summarizer API is running",
    db: states[mongoose.connection.readyState] || "unknown",
    timestamp: new Date().toISOString(),
  });
});
app.use("/api/health", require("./routes/health"));

// Every remaining API route needs a live MongoDB connection.
app.use("/api", ensureDb);

app.use("/api/upload", require("./routes/upload"));
app.use("/api/notes", require("./routes/notes"));
app.use("/api/study", require("./routes/study"));
app.use("/api/auth", require("./routes/auth"));
app.use("/api/google", require("./routes/google-auth"));

app.get("/api/verify-token", async (req, res) => {
  try {
    const token = req.headers.authorization?.replace("Bearer ", "");
    if (!token) return res.status(401).json({ error: "No token provided" });

    const jwt = require("jsonwebtoken");
    const decoded = jwt.verify(token, require("./config/jwt").JWT_SECRET);

    const User = require("./models/User");
    const user = await User.findById(decoded.userId).select(
      "-password -driveRefreshToken"
    );
    if (!user) return res.status(404).json({ error: "User not found" });

    res.json({ success: true, user, valid: true });
  } catch (error) {
    console.error("Token verification error:", error);
    res.status(401).json({ error: "Invalid or expired token" });
  }
});

app.use((err, req, res, next) => {
  if (err && err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({
      error: "That file is over 25 MB. Please choose a smaller one.",
    });
  }
  res.status(500).json({ error: err.message || "Internal server error" });
});

module.exports = app;

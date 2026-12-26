const mongoose = require("mongoose");

// Reuse one connection promise across warm serverless invocations.
let connecting = null;

async function connectDB() {
  if (mongoose.connection.readyState === 1) return true;

  const uri = process.env.MONGO_URI;
  if (!uri || uri.includes("your_mongodb_link_here")) {
    console.warn("[db] MONGO_URI is missing. Lecture history will not load or save.");
    return false;
  }

  if (!connecting) {
    connecting = mongoose
      .connect(uri, {
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        connectTimeoutMS: 10000,
        maxPoolSize: 10,
      })
      .then(() => {
        connecting = null;
        return true;
      })
      .catch((err) => {
        connecting = null;
        console.error("[db] Connection failed:", err.message);
        return false;
      });
  }
  return connecting;
}

// Middleware that guarantees a live database before a route runs.
const ensureDb = async (req, res, next) => {
  const ok = await connectDB();
  if (!ok) {
    return res.status(503).json({
      error: "Database is not connected. Check MONGO_URI and MongoDB Atlas Network Access.",
    });
  }
  next();
};

module.exports = { connectDB, ensureDb };

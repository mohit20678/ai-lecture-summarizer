// Read JWT_SECRET lazily so a missing variable produces a clear error on auth
// routes instead of crashing the entire API function on startup.
function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET is missing or too short. Add it in server/.env (local) or Vercel Environment Variables, then redeploy.");
  }
  return secret;
}

module.exports = {
  getSecret,
  get JWT_SECRET() {
    return getSecret();
  },
};

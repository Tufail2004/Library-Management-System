// check the login token on protected routes
const jwt = require("jsonwebtoken");

function protect(req, res, next) {
  const header = req.headers.authorization;
  const token = header && header.split(" ")[1];
  if (!token) {
    return res.status(401).json({ message: "No token, please login" });
  }
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || "librarysecret");
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Token is not valid" });
  }
}

module.exports = protect;

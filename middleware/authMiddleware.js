const jwt = require('jsonwebtoken');
const User = require("../auth/userSchema");
const config = require("../config");

const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        auth: false,
        message: 'No token provided'
      });
    }

    const token = authHeader.split(' ')[1];

    const decoded = jwt.verify(token, config.JWT_SECRET);

    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        auth: false,
        message: 'User not found'
      });
    }

    if (user.is_blocked === true || user.is_blocked === 'true') {
      return res.status(403).json({
        auth: false,
        blocked: true,
        message: 'Your account has been blocked by admin.'
      });
    }

    req.user = user;
    next();

  } catch (error) {
    console.error("JWT Error:", error.message);

    return res.status(401).json({
      auth: false,
      message: 'Invalid or expired token'
    });
  }
};

module.exports = verifyToken;
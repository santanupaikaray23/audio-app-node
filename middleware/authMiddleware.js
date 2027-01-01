const jwt = require('jsonwebtoken');
const User = require("../auth/userSchema"); 
const config = require("../config");


const verifyToken = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];

    if (!token) {
      return res.status(401).json({
        auth: false,
        message: 'No token provided'
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        auth: false,
        message: 'User not found'
      });
    }

    if (user.is_blocked === 'true' || user.is_blocked === true) {
      return res.status(403).json({
        auth: false,
        blocked: true,
        message: 'Your account has been blocked by admin.'
      });
    }

    req.user = user;
    next();

  } catch (error) {
    return res.status(401).json({
      auth: false,
      message: 'Invalid or expired token'
    });
  }
};

module.exports = verifyToken;
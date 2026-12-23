import logger from '#config/logger.js';
import { jwtToken } from '#utils/jwt.js';
import { cookies } from '#utils/cookies.js';

// Reads the JWT from the `token` cookie (or an `Authorization: Bearer` header)
// and sets req.user = { id, email, role }.
export const authenticateToken = (req, res, next) => {
  const header = req.get('Authorization');
  const token =
    cookies.get(req, 'token') ||
    (header?.startsWith('Bearer ') ? header.slice(7) : undefined);

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const { id, email, role } = jwtToken.verify(token);
    req.user = { id, email, role };
    next();
  } catch (error) {
    logger.warn('Rejected request with invalid token', {
      path: req.path,
      error: error.message,
    });
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

// Use after authenticateToken: requireRole('admin') lets only admins through.
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roles.includes(req.user.role)) {
      logger.warn(
        `User ${req.user.id} (${req.user.role}) denied access to ${req.method} ${req.originalUrl}`
      );
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    next();
  };

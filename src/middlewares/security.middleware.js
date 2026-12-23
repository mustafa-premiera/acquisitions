import aj from '#config/arcjet.js';
import Logger from '#config/logger.js';
import { slidingWindow } from '@arcjet/node';

const securityMiddleware = async (req, res, next) => {
  try {
    const role = req.user?.role || 'guest';

    let message;
    let limit;

    switch (role) {
      case 'admin':
        // Admins are allowed to bypass security checks
        limit = 20;
        message = 'Admin request limit exceed (20 per minute). Slow down.';
        break;
      case 'user':
        // Users are allowed to bypass security checks
        limit = 10;
        message = 'User request limit exceed (10 per minute). Slow down.';
        break;
      case 'guest':
        // Guests and other roles will be checked by Arcjet
        limit = 5;
        message = 'Guest request limit exceed (5 per minute). Slow down.';
        break;
    }

    const client = aj.withRule(
      slidingWindow({
        mode: 'LIVE',
        windowSize: 60,
        max: limit,
        interval: 10,
        capacity: limit,
        name: '${role}-rate-limit',
      })
    );

    const decision = await client.protect(req);

    if (decision.isDenied() && decision.reason.isBot()) {
      Logger.warn('Bot request Blocked', {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        path: req.path,
      });
      return res
        .status(403)
        .json({
          error: 'Forbidden',
          message: 'Access denied. Automated request are not allowed.',
        });
    }

    if (decision.isDenied() && decision.reason.isShield()) {
      Logger.warn('Shield request blocked', {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        path: req.path,
        method: req.method,
      });
      return res
        .status(403)
        .json({
          error: 'Forbidden',
          message: 'Access denied. Shield protection triggered.',
        });
    }

    if (decision.isDenied() && decision.reason.isRateLimit()) {
      Logger.warn('Rate limit exceeded', {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        path: req.path,
        method: req.method,
      });
      return res
        .status(429)
        .json({
          error: 'Too Many Requests',
          message: 'Access denied. Rate limit exceeded.',
        });
    }

    next();
  } catch (error) {
    console.error('Error in Arcjet middleware:', error);
    res
      .status(500)
      .json({
        error: 'Internal Server Error',
        message: 'An error occurred while processing your request.',
      });
  }
};

export default securityMiddleware;

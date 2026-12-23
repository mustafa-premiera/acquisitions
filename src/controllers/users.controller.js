import logger from '#config/logger.js';
import { formatValidationErrors } from '#utils/format.js';
import { jwtToken } from '#utils/jwt.js';
import { cookies } from '#utils/cookies.js';
import {
  userIdSchema,
  updateUserSchema,
} from '#validations/users.validation.js';
import {
  getAllUsers,
  getUserById as getUserByIdService,
  updateUser as updateUserService,
  deleteUser as deleteUserService,
} from '#services/users.service.js';

export const fetchAllUsers = async (req, res) => {
  try {
    logger.info('Fetching all users');
    const allUsers = await getAllUsers();
    res.status(200).json({ users: allUsers, count: allUsers.length });
  } catch (error) {
    logger.error('Error fetching users:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
};

export const getUserById = async (req, res, next) => {
  try {
    const validationResult = userIdSchema.safeParse(req.params);
    if (!validationResult.success) {
      return res
        .status(400)
        .json({ error: formatValidationErrors(validationResult.error.issues) });
    }

    const { id } = validationResult.data;
    logger.info(`Fetching user ${id}`);
    const user = await getUserByIdService(id);

    res.status(200).json({ message: 'User retrieved successfully', user });
  } catch (error) {
    logger.error('Error fetching user by id:', error);
    if (error.message === 'User not found') {
      return res.status(404).json({ error: 'User not found' });
    }

    next(error);
  }
};

export const updateUser = async (req, res, next) => {
  try {
    const idResult = userIdSchema.safeParse(req.params);
    if (!idResult.success) {
      return res
        .status(400)
        .json({ error: formatValidationErrors(idResult.error.issues) });
    }

    const bodyResult = updateUserSchema.safeParse(req.body);
    if (!bodyResult.success) {
      return res
        .status(400)
        .json({ error: formatValidationErrors(bodyResult.error.issues) });
    }

    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { id } = idResult.data;
    const updates = bodyResult.data;
    const isAdmin = req.user.role === 'admin';
    const isSelf = req.user.id === id;

    if (!isSelf && !isAdmin) {
      logger.warn(`User ${req.user.id} tried to update user ${id}`);
      return res
        .status(403)
        .json({ error: 'You can only update your own information' });
    }

    if (updates.role !== undefined && !isAdmin) {
      logger.warn(`User ${req.user.id} tried to change a role`);
      return res
        .status(403)
        .json({ error: 'Only admins can change user roles' });
    }

    const user = await updateUserService(id, updates);

    // Keep the caller's session in step with their new email or role
    if (isSelf) {
      cookies.set(
        res,
        'token',
        jwtToken.sign({ id: user.id, email: user.email, role: user.role })
      );
    }

    logger.info(`User ${id} updated by user ${req.user.id}`);
    res.status(200).json({
      message: 'User updated successfully',
      user: {
        id: user.id,
        name: user.username,
        email: user.email,
        role: user.role,
        updatedAt: user.updatedAt,
      },
    });
  } catch (error) {
    logger.error('Error updating user:', error);
    if (error.message === 'User not found') {
      return res.status(404).json({ error: 'User not found' });
    }
    if (error.message === 'Email already in use') {
      return res.status(409).json({ error: 'Email already exists' });
    }

    next(error);
  }
};

export const deleteUser = async (req, res, next) => {
  try {
    const validationResult = userIdSchema.safeParse(req.params);
    if (!validationResult.success) {
      return res
        .status(400)
        .json({ error: formatValidationErrors(validationResult.error.issues) });
    }

    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { id } = validationResult.data;
    const isAdmin = req.user.role === 'admin';
    const isSelf = req.user.id === id;

    if (!isSelf && !isAdmin) {
      logger.warn(`User ${req.user.id} tried to delete user ${id}`);
      return res
        .status(403)
        .json({ error: 'You can only delete your own account' });
    }

    await deleteUserService(id);

    // A deleted account must not keep a live session
    if (isSelf) {
      cookies.clear(res, 'token');
    }

    logger.info(`User ${id} deleted by user ${req.user.id}`);
    res.status(200).json({ message: 'User deleted successfully' });
  } catch (error) {
    logger.error('Error deleting user:', error);
    if (error.message === 'User not found') {
      return res.status(404).json({ error: 'User not found' });
    }

    next(error);
  }
};

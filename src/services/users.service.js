import logger from '#config/logger.js';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '#config/database.js';
import { users } from '#models/user.model.js';
import { hashPassword } from '#services/auth.service.js';

// Columns safe to return to clients (never the password hash)
const publicColumns = {
  id: users.id,
  username: users.username,
  email: users.email,
  role: users.role,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

export const getAllUsers = async () => {
  try {
    return await db.select(publicColumns).from(users);
  } catch (error) {
    logger.error('Error fetching users:', error);
    throw error;
  }
};

export const getUserById = async id => {
  const [user] = await db
    .select(publicColumns)
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!user) {
    throw new Error('User not found');
  }

  return user;
};

export const updateUser = async (id, updates) => {
  await getUserById(id); // throws 'User not found'

  const { name, email, password, role } = updates;
  const values = { updatedAt: new Date() };

  if (name !== undefined) values.username = name;
  if (role !== undefined) values.role = role;
  if (password !== undefined) values.password = await hashPassword(password);

  if (email !== undefined) {
    const [emailOwner] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), ne(users.id, id)))
      .limit(1);
    if (emailOwner) {
      throw new Error('Email already in use');
    }
    values.email = email;
  }

  const [updatedUser] = await db
    .update(users)
    .set(values)
    .where(eq(users.id, id))
    .returning(publicColumns);

  logger.info(`User ${updatedUser.email} updated successfully`);
  return updatedUser;
};

export const deleteUser = async id => {
  await getUserById(id); // throws 'User not found'

  const [deletedUser] = await db
    .delete(users)
    .where(eq(users.id, id))
    .returning({ id: users.id, email: users.email });

  logger.info(`User ${deletedUser.email} deleted successfully`);
  return deletedUser;
};

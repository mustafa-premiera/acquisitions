import logger from '#config/logger.js';
import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import { db } from '#config/database.js';
import { users } from '#models/user.model.js';

export const hashPassword = async password => {
  try {
    return await bcrypt.hash(password, 10);
  } catch (error) {
    logger.error('Error hashing password:', error);
    throw new Error('Failed to hash password', { cause: error });
  }
};

export const comparePassword = async (password, hashedPassword) => {
  try {
    return await bcrypt.compare(password, hashedPassword);
  } catch (error) {
    logger.error('Error comparing password:', error);
    throw new Error('Failed to compare password', { cause: error });
  }
};

export const createUser = async ({ name, email, password, role }) => {
  const [existingUser] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existingUser) {
    throw new Error('User with this email already exists');
  }

  const hashedPassword = await hashPassword(password);
  const [newUser] = await db
    .insert(users)
    .values({ username: name, email, password: hashedPassword, role })
    .returning({
      id: users.id,
      username: users.username,
      email: users.email,
      role: users.role,
      createdAt: users.createdAt,
    });

  logger.info(`User ${newUser.email} created successfully`);
  return newUser;
};

export const authenticateUser = async ({ email, password }) => {
  const [existingUser] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (!existingUser) {
    throw new Error('User not found');
  }

  const isPasswordValid = await comparePassword(
    password,
    existingUser.password
  );
  if (!isPasswordValid) {
    throw new Error('Invalid password');
  }

  logger.info(`User ${existingUser.email} authenticated successfully`);
  return {
    id: existingUser.id,
    username: existingUser.username,
    email: existingUser.email,
    role: existingUser.role,
    createdAt: existingUser.createdAt,
  };
};

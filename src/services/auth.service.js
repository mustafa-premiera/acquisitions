 import logger from '#config/logger.js';
 import bcrypt from 'bcrypt';
 import { eq } from 'drizzle-orm';
 import { db } from '#config/database.js';
 import { users } from '#models/users.js';

export const hashPassword = async (password) => {
  try {
    return await bcrypt.hash(password, 10);
  } catch (error) {
    logger.error('Error hashing password:', error);
    throw new Error('Failed to hash password');
  }
};

export const createUser = async (userData) => {
  try {
    // Simulate user creation logic (e.g., saving to a database)
    // For demonstration purposes, we'll just return the user data with a hashed password
    const existingUser = await db.select().from(users).where(eq(users.email, userData.email)).get();
    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    const hashedPassword = await hashPassword(userData.password);
    const [newUser] = await db.insert(users).values({ ...userData, password: hashedPassword }).returning();
    logger.info('User created successfully:', newUser);
    return newUser;
  } catch (error) {
    logger.error('Error creating user:', error);
    throw new Error('Failed to create user');
  }
};

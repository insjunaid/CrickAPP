import { pgTable, text, boolean, timestamp, index } from 'drizzle-orm/pg-core';
const key = () => text().primaryKey(),
  time = () => timestamp({ withTimezone: true }).notNull(),
  timestamps = () => ({ createdAt: time().defaultNow(), updatedAt: time().defaultNow() });
export const user = pgTable('user', {
  id: key(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  phoneNumber: text().unique(),
  phoneNumberVerified: boolean().default(false),
  ...timestamps(),
});
const owner = () =>
  text()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });
export const session = pgTable(
  'session',
  {
    id: key(),
    userId: owner(),
    token: text().notNull().unique(),
    expiresAt: time(),
    ipAddress: text(),
    userAgent: text(),
    ...timestamps(),
  },
  (t) => [index().on(t.userId)],
);
export const account = pgTable(
  'account',
  {
    id: key(),
    userId: owner(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    ...timestamps(),
  },
  (t) => [index().on(t.userId)],
);
export const verification = pgTable(
  'verification',
  {
    id: key(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: time(),
    ...timestamps(),
  },
  (t) => [index().on(t.identifier)],
);

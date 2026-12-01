import { betterAuth } from 'better-auth';
import { bearer, phoneNumber } from 'better-auth/plugins';
import { expo } from '@better-auth/expo';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import * as schema from './auth-schema.ts';
export function makeAuth(
  db: Parameters<typeof drizzleAdapter>[0],
  env: NodeJS.ProcessEnv,
  sendOTP?: (phone: string, otp: string) => Promise<void>,
) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {};
  if (!env.BETTER_AUTH_URL || !env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32)
    throw Error('Configure BETTER_AUTH_URL and a strong BETTER_AUTH_SECRET.');
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    trustedOrigins: ['pitchpro://'],
    socialProviders: google,
    plugins: [
      expo(),
      bearer(),
      phoneNumber({
        otpLength: 6,
        expiresIn: 300,
        allowedAttempts: 3,
        signUpOnVerification: {
          getTempEmail: (phone) => phone.slice(1) + '@phone.pitchpro.invalid',
          getTempName: () => 'Scorer',
        },
        sendOTP: async ({ phoneNumber: phone, code }) => {
          if (sendOTP) return sendOTP(phone, code);
          if (!env.SMS_WEBHOOK_URL?.startsWith('https://') || !env.SMS_WEBHOOK_TOKEN)
            throw Error('SMS delivery unavailable.');
          const response = await fetch(env.SMS_WEBHOOK_URL, {
            method: 'POST',
            headers: {
              authorization: 'Bearer ' + env.SMS_WEBHOOK_TOKEN,
              'content-type': 'application/json',
            },
            body: JSON.stringify({ to: phone, code }),
            signal: AbortSignal.timeout(10000),
          });
          if (!response.ok) throw Error('SMS delivery failed.');
        },
      }),
    ],
  });
}

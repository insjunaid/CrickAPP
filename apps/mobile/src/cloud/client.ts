import { createAuthClient } from 'better-auth/react';
import { expoClient } from '@better-auth/expo/client';
import { phoneNumberClient } from 'better-auth/client/plugins';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { addNetworkStateListener } from 'expo-network';
import type { SquadRepository } from '../db/squad';
import { setting, setSetting } from '../db/storage';
import { sync, type RequestCloud } from './sync';

export const origin = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
function makeClient() {
  if (!origin)
    throw Error(
      'Cloud sign-in is unavailable in this build. Your local scorebook is ready to use.',
    );
  return createAuthClient({
    baseURL: origin,
    plugins: [
      expoClient({ scheme: 'pitchpro', storagePrefix: 'pitchpro_auth', storage: SecureStore }),
      phoneNumberClient(),
    ],
  });
}
let client: ReturnType<typeof makeClient> | undefined;
export const auth = () => (client ??= makeClient());
export function transport(token: string): RequestCloud {
  return async (path, body, method) => {
    if (!origin) throw Error('Cloud service is unavailable.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(origin + '/v1' + path, {
        method: method ?? (body ? 'POST' : 'GET'),
        headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        signal: controller.signal,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const value = await response.json();
      if (
        !response.ok &&
        !(response.status === 409 && path.endsWith('/scorer/claim') && value.ok === false)
      )
        throw Error(value.error ?? 'Cloud request failed.');
      return value;
    } finally {
      clearTimeout(timeout);
    }
  };
}
export function accountRequest(repo: SquadRepository) {
  const session = credentials();
  if (!session || session.owner !== setting(repo.db, 'cloudOwner'))
    throw Error('Sign in again to sync.');
  return transport(session.token);
}
function credentials(): { owner: string; token: string } | null {
  return JSON.parse(SecureStore.getItem('pitchpro.session') ?? 'null');
}
export const remember = (owner: string, token: string) =>
  SecureStore.setItem('pitchpro.session', JSON.stringify({ owner, token }));
export async function forget() {
  await SecureStore.deleteItemAsync('pitchpro.session');
  await auth()
    .signOut()
    .catch(() => {});
}
let running: Promise<void> | undefined;
export function syncNow(repo: SquadRepository) {
  if (!setting(repo.db, 'cloudOwner')) return Promise.resolve();
  const generation = setting(repo.db, 'cloudGeneration');
  return (running ??= Promise.resolve()
    .then(() => sync(repo, accountRequest(repo)))
    .catch((e) => {
      if (setting(repo.db, 'cloudGeneration') === generation)
        setSetting(repo.db, 'cloudStatus', String(e));
      throw e;
    })
    .finally(() => {
      running = undefined;
    }));
}
export function backgroundSync(repo: SquadRepository) {
  let stopped = false,
    delay = 60000,
    timer: ReturnType<typeof setTimeout>;
  async function tick() {
    clearTimeout(timer);
    if (stopped) return;
    try {
      await syncNow(repo);
      delay = 60000;
    } catch {
      delay = Math.min(300000, delay * 2);
    }
    if (!stopped) {
      clearTimeout(timer);
      timer = setTimeout(() => void tick(), delay);
    }
  }
  const app = AppState.addEventListener('change', (s) => {
    if (s === 'active') void tick();
  });
  const net = addNetworkStateListener((s) => {
    if (s.isConnected) void tick();
  });
  void tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    app.remove();
    net.remove();
  };
}

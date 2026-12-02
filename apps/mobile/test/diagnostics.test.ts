import { beforeEach, it, expect, vi } from 'vitest';
import type { ReactNativeOptions } from '@sentry/react-native';
const sdk = vi.hoisted(() => ({
  init: vi.fn<(options: ReactNativeOptions) => void>(),
  close: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock('@sentry/react-native', () => sdk);
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '0.1.0' } } }));
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});
it('guest crash reporting requires consent and drops identifying event data', async () => {
  vi.stubEnv('EXPO_PUBLIC_SENTRY_DSN', 'https://public@example.invalid/1');
  try {
    const { configureReports, reportError } = await import('../src/diagnostics');
    await configureReports(false);
    expect(sdk.init).not.toHaveBeenCalled();
    await configureReports(true);
    const sanitize = sdk.init.mock.calls[0]![0].beforeSend!;
    const event = {
      type: undefined,
      user: { email: 'private@example.test' },
      request: { url: 'https://private.invalid' },
      exception: {
        values: [
          {
            value: 'Private player',
            stacktrace: { frames: [{ filename: 'private-path', lineno: 42 }] },
          },
        ],
      },
    };
    const clean = JSON.stringify(await sanitize(event, {}));
    expect(clean).toContain('42');
    expect(clean.toLowerCase()).not.toContain('private');
    await configureReports(false);
    expect(sdk.close).toHaveBeenCalledOnce();
    expect(await sanitize(event, {})).toBeNull();
    reportError(Error('local'));
    expect(sdk.captureException).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

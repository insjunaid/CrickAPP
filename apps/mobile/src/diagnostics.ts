import Constants from 'expo-constants';
import type { Connection } from './db/storage';
import { setting, setSetting } from './db/storage';
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
export const reportsAvailable = Boolean(dsn);
let wanted = false;
let sdk: typeof import('@sentry/react-native') | undefined;
let changes = Promise.resolve();
export function configureReports(enabled: boolean) {
  wanted = enabled && Boolean(dsn);
  changes = changes
    .catch(() => {})
    .then(async () => {
      if (!wanted) {
        if (sdk) {
          await sdk.close();
          sdk = undefined;
        }
        return;
      }
      if (sdk || !dsn) return;
      const module = await import('@sentry/react-native');
      if (!wanted) return;
      module.init({
        dsn,
        release: 'pitchpro@' + (Constants.expoConfig?.version ?? 'development'),
        sendDefaultPii: false,
        maxBreadcrumbs: 0,
        tracesSampleRate: 0,
        attachScreenshot: false,
        attachViewHierarchy: false,
        enableAutoSessionTracking: true,
        beforeSend: (event) =>
          wanted
            ? {
                type: event.type,
                ...(event.event_id && { event_id: event.event_id }),
                ...(event.release && { release: event.release }),
                level: 'error',
                exception: {
                  values:
                    event.exception?.values?.map((e) => ({
                      type: 'ApplicationError',
                      value: 'Application error',
                      mechanism: { type: 'generic', handled: e.mechanism?.handled ?? true },
                      stacktrace: {
                        frames:
                          e.stacktrace?.frames?.map((f) => ({
                            ...(f.lineno !== undefined && { lineno: f.lineno }),
                            ...(f.colno !== undefined && { colno: f.colno }),
                            filename: 'app.bundle',
                          })) ?? [],
                      },
                    })) ?? [],
                },
              }
            : null,
      });
      sdk = module;
    });
  return changes;
}
export const restoreReports = (db: Connection) =>
  configureReports(setting(db, 'crashReports') === 'on');
export async function chooseReports(db: Connection, on: boolean) {
  setSetting(db, 'crashReports', on ? 'on' : 'off');
  await configureReports(on);
}
export function reportError(error: Error) {
  if (wanted) sdk?.captureException(error);
}

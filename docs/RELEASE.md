# Internal release

Run mobile commands from `apps/mobile` after `pnpm install --frozen-lockfile` at the repository root.

1. Run `pnpm lint`, `pnpm typecheck` and `pnpm test` from the root. Verify an offline first launch, the first committed delivery, and the 50-match Career timing on the release emulator. The timing files in the GitHub Actions artifact contain the observed values.
2. Link the app to the intended Expo project with `eas init`. Keep the generated project ID with the release configuration. The preview profile builds an installable Android APK. Run `eas build --platform android --profile preview` to inspect the install icon, splash screen, backup and sign-in choices.
3. Build the Play bundle with `eas build --platform android --profile production`. Verify package ID `app.pitchpro.mobile` and configure the app's upload key. With Play Console internal testers and the service account configured, submit the chosen build using `eas submit --platform android --profile production --id <build-id>`.
4. For iOS, configure signing for `app.pitchpro.mobile` in the intended Apple team, then run `eas build --platform ios --profile production`.
5. For an instrumented beta, configure `EXPO_PUBLIC_SENTRY_DSN` on mobile and `SENTRY_DSN` on the API. Set `SENTRY_ORG`, `SENTRY_PROJECT` and the private `SENTRY_AUTH_TOKEN` in the build environment for source map upload. Test opting in and opting out from Backup. Optional cloud accounts use the separate variables in API.md.
6. Review crash-free sessions for the beta release across the test period. Record the release, dates, consenting session count, crashed sessions and the crash-free percentage. The roadmap requires more than 99.5%. A build without observed beta sessions has no measured rate.

Store accounts, credentials, tester invitations and any charges require the project owner's participation.

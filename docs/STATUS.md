# KAIRO development status

## 9 December 2026 · Android wallet baseline

| Acceptance | State | Local evidence |
| --- | --- | --- |
| A01 · Official scaffold | Generated and committed | See [provenance](PROVENANCE.md) for the CLI, catalog and baseline commit. |
| A01 · Dependency installation | Passed | npm installed 1,040 packages. The lockfile pins the resolved versions. |
| A01 · Static checks | Passed | `npx tsc --noEmit` and `npm run lint:check` exited successfully. |
| A01 · Prebuild and bundle | Passed | Expo generated the Android project and Metro exported the Android Hermes bundle. |
| A02 · Native installation and launch | Pending | Requires the native APK and a booted device. |
| A03 · Wallet interaction | Pending | Requires actual authorization, rejection, reconnection, message signing and transaction signing. |
| A04 · Seeker hardware | Pending | Requires a physical Seeker to verify device-specific capabilities. |
| A05–A40 · Product features and release | Planned | See the [acceptance criteria](build-package/testing/ACCEPTANCE-CRITERIA.md). |

The current checkout is an Android development baseline. The GitHub Actions workflow builds an x86_64 debug APK for emulator testing. Release signing, provider credentials, public deployment and real-fund operations are separate release steps.

### Local infrastructure

`scripts/dev-services up` starts PostgreSQL 17 and Redis 7.4 in Docker with persistent volumes, loopback ports and local credentials. Authenticated SQL insertion and retrieval at six decimal places and an authenticated Redis ping passed, including after repeating startup. See the [local services guide](../infra/dev/README.md).

The local Solana validator returned healthy and reported version 1.18.26. See the [wallet acceptance procedure](WALLET-BASELINE.md) for test funding, native signing and evidence collection.

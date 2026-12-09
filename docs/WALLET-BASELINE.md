# Native wallet acceptance

Run this procedure on the template before changing wallet code. The local validator keeps all test funding on the developer machine. Use a disposable Fake Wallet account. Log the app commit, Android API level, wallet version, network, result and whether anything was broadcast. A message or transaction signature alone does not establish on-chain settlement.

## Prepare the emulator

The inspected build uses Node 24, Java 21 with a Java 17 toolchain available to Gradle, Android SDK 37, Build Tools 37.0.0 and NDK 27.1.12297006. The test device in this workspace is an Android 35 x86_64 emulator. Start an Android device, then run these commands from the project root.

```sh
npm ci
npx expo prebuild --platform android --no-install
(cd android && ./gradlew :app:assembleDebug -PreactNativeArchitectures=x86_64 --max-workers=3)
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
npx --yes solana-mobile@0.6.0 device install fakewallet --device emulator-5554
adb reverse tcp:8090 tcp:8090
adb reverse tcp:8899 tcp:8899
adb reverse tcp:8900 tcp:8900
npx expo start --dev-client --localhost --port 8090
```

For a physical ARM64 phone, select `arm64-v8a` in the Gradle command and use its serial for installation. Metro serves the development client.

## Use a local chain

```sh
docker run --name kairo-test-chain -d \
  -p 127.0.0.1:8899:8899 -p 127.0.0.1:8900:8900 \
  --entrypoint solana-test-validator solanalabs/solana:v1.18.26 --rpc-port 8899
curl --fail http://127.0.0.1:8899/health
```

In the template's cluster settings, configure Localhost with `http://127.0.0.1:8899` and select it. On the wallet screen connect a dedicated Fake Wallet account. Copy its public address. Supply that address as PUBLIC_ADDRESS below. The validator's faucet credits test SOL to cover the fee check in the template's Sign Transaction flow.

```sh
docker exec kairo-test-chain solana airdrop 1 PUBLIC_ADDRESS --url http://localhost:8899
```

## Record A03

1. Cancel a connection request and confirm the app recovers. Reconnect and authorize the test account.
2. Under Tools → Wallet Actions, use Sign Message. Approve in Fake Wallet and check for “Message signed” in the app.
3. Use Sign Transaction with a short memo on Localhost. Check the wallet review, approve, and verify “Transaction signed” in the app. This action returns the signed memo locally.
4. Disconnect and reconnect. Record which account and cluster the app restores.
5. Retain redacted screenshots of the handoff and results. Identify emulator and Fake Wallet explicitly. Record actual outcomes in STATUS.md.

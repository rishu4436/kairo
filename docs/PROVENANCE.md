# Android baseline

On 9 December 2026 the Solana Mobile CLI 0.6.0 listed the official template `gh:solana-mobile/templates/mobile/expo-kit-wallet`. The project was generated with Node 24.22.3 and npm 11.19.1.

```sh
npx --yes solana-mobile@0.6.0 create kairo --template expo-kit-wallet --skip-git --skip-install
```

The CLI renamed the project and completed its template initialization. Its output was copied into the existing empty Kairo checkout and committed before installing dependencies. The unmodified baseline commit is `f622031bdb25c85088dae3be6fad3f169a8584a9`. The upstream catalog HEAD observed immediately after generation was `44efac78c3391a896c84e4521917995bc7f057cf`. The npm lockfile records the subsequent install. [Upstream wallet template](https://github.com/solana-mobile/templates/tree/44efac78c3391a896c84e4521917995bc7f057cf/mobile/expo-kit-wallet)

The baseline includes the upstream developer tools and network selector. For wallet acceptance testing select Devnet and use a dedicated test wallet. The Sign Transaction tool prepares a memo, checks that the wallet can pay the Devnet fee, asks for a signature and returns the signature locally. Sign and Send is a separate action. Acceptance evidence must identify the action exercised, device and network.

The owner-supplied specifications and visual assets are under [build-package](build-package/START-HERE.md).

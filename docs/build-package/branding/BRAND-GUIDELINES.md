# KAIRO brand and EVE design system

## Authoritative assets
- `KAIRO-logo-master.png`: violet ribbon K + custom uppercase white wordmark, dark space background; use in presentation/splash (not as wallpaper across all screens).
- `KAIRO-symbol.png`: isolated ribbon mark, transparent derived raster. Preserve proportions. Do not use the old line-based K, add orbit ring to brand logo, or change wordmark.
- `KAIRO-wordmark.png`, `KAIRO-horizontal-lockup.png`: extracted wordmark and composition for dark surfaces. For light UI create dark monochrome variant from master shape and verify contrast; never simply place white lettering on white. Wordmark may be rendered with brand text on small screens. No need to rescale master beyond native resolution. Reconstruct as vector paths only if needed and compare with original; these supplied files are PNG, not editable vector masters.
- `KAIRO-app-icon.png` 1024px square, opaque; `KAIRO-adaptive-foreground.png` 1024px transparent mark centered within safe region. Background #0D0D18; verify Android adaptive mask clipping and actual launcher rendering. Generate density variants using native Android/Expo tooling. Store artwork, not third-party marks.
- `EVE-character.png` original transparent 3D reference; `EVE-avatar.png` padded square for chat. EVE is a compact floating drone with a sculpted triangular ceramic pod, visor, lavender eyes, detached fins, halo and K emblem. Preserve silhouette, lavender light, character scale and original expression. No Pixar assets, movie audio/voice or replica model. Use avatar in messages, full character on welcome/assistant hero, small contextual icon in header. No EVE on every card.
- `DESIGN-TOKENS.json` canonical theme values. Use typed generated tokens. Dark and light modes; high contrast in light theme uses darker purple, green and red. Color alone cannot communicate loss/risk.

## Brand language
KAIRO (uppercase wordmark, Kairo in natural prose); EVE (uppercase). Taglines: Make every move count. / Intelligence for every move. Product tone concise, confident, calm; use direct language and real evidence. Do not promise returns or call users wealthy by default. Use original brand, no implied relationship to Dreamcash, Solana Mobile, CoinGecko beyond accurately attributed integrations. Formal trademark/name/domain and artwork clearance needed before release.

## Composition
20dp margin, 8dp baseline, 48dp action targets; hero balance 36sp Inter tabular, section headings 20–26sp Manrope, labels 13sp and captions at least 12sp with font scaling. 16dp card, 12dp controls, 24dp bottom sheets. Use semantic tokens. Main surfaces matte midnight, raised dark slate, fine neutral borders, restrained lavender accent. One dominant primary action per view. Charts clean with crosshair, axis/timeframe, source and time. Avoid neon overload, fake ticker movement, giant gradients everywhere and cluttered cards. Maintain same hierarchy in light theme. Actual Android system bars and gestures; no fake phone chrome in production.

## Motion and assets
Idle gentle 3.5s float, subtle halo pulse; listening eyes respond with consent, analyzing scan glow and progress, warning amber outline and explanatory text, success short 250ms expression, error/offline calm. Use native transforms or original animation artwork; source image is static, not a 3D mesh/rig. No constant expensive effects or fake loading. No EVE movement over wallet approval. Keep reduced-motion alternative. App splash static or brief, no startup delay for animation. Optimize bitmap formats and sizes, lazy-load high resolution, keep alpha. Respect font licenses. Check small icon legibility and 16–48dp variants. Use native SVG/vector line icons from licensed library, with labels.

## Visual priority
`KAIRO-visual-direction.png` is generated concept art; brand shape, values, text and navigation can differ. The five canonical tabs are Home, Markets, Trade, Wealth, Portfolio; EVE is a global assistant, not a tab. Use `KAIRO-screen-reference.png` and written specs for geometry; never import the concept board as a screenshot shell. Screens are static visual targets, not test evidence.

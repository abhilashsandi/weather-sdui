# apps/mobile

The Expo app (SDK 58, React Native 0.88). It asks the BFF for the same screens as the website and draws them with `@weather-sdui/ui-native`.

- **It calls only the BFF's `/graphql`** (`src/bff.ts`, `src/config.ts`), sending its platform and `RENDERER_VERSION`. That version decides which layout version it gets.
- **Versions:** they come from the `mobile` catalog in `pnpm-workspace.yaml`, matched to the Expo SDK. Upgrade with Expo's own tools, not by editing versions by hand.
- **Timeouts:** keep the client timeout (12 s) longer than the BFF's backend timeout (8 s).
- **No business logic or layout here.** Change screens in the registry, and components in `packages/ui-native`.
- **Tests:** unit tests live in `packages/ui-native`. The browser version is tested in `e2e/tests/mobile.spec.ts`. A real phone is tested by hand in Expo Go; see `docs/mobile.md`.
- **Skills:** follow `vercel-react-native-skills` and `json-render-react-native`.

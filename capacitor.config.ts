import type { CapacitorConfig } from '@capacitor/cli';

// The ChairQueue phone app. Its screens are built into the app (`npm run app:build` puts them in
// dist-app/); only live data comes from the internet. There is no `server.url` here on purpose:
// an app that just opens the website would be turned down by the App Store.
const config: CapacitorConfig = {
  appId: 'com.chairqueue.app',
  appName: 'ChairQueue',
  webDir: 'dist-app',
  backgroundColor: '#ffffff',
  zoomEnabled: false,
  ios: { contentInset: 'never', scheme: 'ChairQueue' },
  android: { allowMixedContent: false },
  plugins: {
    // Pages run edge to edge and keep clear of the phone's own bars themselves (src/styles/phone-app.css).
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover', style: 'LIGHT' },
    SplashScreen: { launchAutoHide: false, launchShowDuration: 4000, backgroundColor: '#111214', showSpinner: false },
    // Sign-in itself is done by the same Firebase code as the website; the phone only provides
    // Google's and Apple's own sign-in windows.
    FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com', 'apple.com'] },
    FirebaseMessaging: { presentationOptions: ['alert', 'sound'] },
  },
  experimental: {
    ios: { spm: { swiftToolsVersion: '6.1', packageTraits: { '@capacitor-firebase/authentication': ['Google'] } } },
  },
};
export default config;

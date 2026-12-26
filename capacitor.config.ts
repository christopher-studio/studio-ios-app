import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.christopherstudio.studio',
  appName: 'STUDIO',
  webDir: 'www',
  // Bundled-assets app: no server.url. The WebView serves the snapshot in
  // www/ from inside the app package, so the portal works fully offline.
  // (A remote-URL wrapper is deliberately NOT used — see RECORD.md §2/§5.)
  ios: {
    backgroundColor: '#131418',
    contentInset: 'never',
    preferredContentMode: 'mobile',
    limitsNavigationsToAppBoundDomains: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;

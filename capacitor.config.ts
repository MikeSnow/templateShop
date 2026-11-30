import type { CapacitorConfig } from '@capacitor/cli';

// App Android (APK) a partir de la misma web. Ver docs/APK.md
const config: CapacitorConfig = {
  appId: 'com.plantilla.tienda',
  appName: 'Bastión Gestión',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;

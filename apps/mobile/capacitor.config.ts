import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'org.matruraksha.app',
  appName: 'MatruRaksha',
  webDir: '../web/dist',
  android: {
    // Release builds must talk to an HTTPS backend; debug builds allow cleartext via src/debug manifest.
    allowMixedContent: false,
  },
  server: { androidScheme: 'https' },
  plugins: {
    // Route fetch() through native HTTP: no CORS / mixed-content problems with a LAN backend.
    CapacitorHttp: { enabled: true },
    CapacitorSQLite: {
      androidIsEncryption: true,
      androidBiometric: { biometricAuth: false },
    },
    LocalNotifications: { smallIcon: 'ic_stat_matruraksha', iconColor: '#0F766E' },
    PushNotifications: { presentationOptions: ['badge', 'sound', 'alert'] },
  },
};

export default config;

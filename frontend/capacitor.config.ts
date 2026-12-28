import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.dursunmuslu.orvia',
  appName: 'Orvia HR',
  webDir: 'dist/hr-management-frontend/browser',
  plugins: {
    // Açık renkli üst bar üzerinde koyu saat/pil simgeleri
    SystemBars: { style: 'LIGHT' }
  }
};

export default config;

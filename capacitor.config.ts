import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.bookie.android',
  appName: 'Bookie',
  webDir: 'dist',
  server: { androidScheme: 'https', hostname: 'localhost' },
  android: { backgroundColor: '#ffe000' },
  plugins: { SystemBars: { insetsHandling: 'disable', style: 'LIGHT' } },
}

export default config

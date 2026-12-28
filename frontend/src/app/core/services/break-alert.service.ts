import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export interface BreakAlert {
  /** Sabit kimlik: aynı tür uyarı yeniden planlandığında eskisinin yerine geçer. */
  id: number;
  title: string;
  body: string;
  at: Date;
}

const CHANNEL_ID = 'breaks';
const ALERT_IDS = [101, 102, 103, 104];

/**
 * Mola uyarılarını telefonun kendi bildirim sistemine planlar; ekran kapalıyken
 * veya uygulama arka plandayken de çalışır. Tarayıcıda sessizce devre dışıdır.
 */
@Injectable({ providedIn: 'root' })
export class BreakAlertService {
  readonly isNative = Capacitor.isNativePlatform();

  private signature = '';
  private queue: Promise<void> = Promise.resolve();
  private channelReady = false;

  async requestPermission(): Promise<void> {
    if (!this.isNative) return;
    try {
      const { display } = await LocalNotifications.checkPermissions();
      if (display !== 'granted' && display !== 'denied') await LocalNotifications.requestPermissions();
      this.signature = '';
    } catch {
      /* İzin verilmezse uygulama içi uyarılar çalışmaya devam eder */
    }
  }

  /** Verilen listeyi telefondaki tek geçerli mola uyarı planı yapar. */
  sync(alerts: BreakAlert[]): void {
    if (!this.isNative) return;
    const upcoming = alerts.filter((a) => a.at.getTime() > Date.now() + 1000);
    const signature = upcoming.map((a) => `${a.id}:${Math.round(a.at.getTime() / 5000)}`).join('|');
    if (signature === this.signature) return;
    this.signature = signature;
    this.queue = this.queue.then(() => this.apply(upcoming)).catch(() => {
      this.signature = '';
    });
  }

  clear(): void {
    this.sync([]);
  }

  private async apply(alerts: BreakAlert[]): Promise<void> {
    if (!this.channelReady) {
      await LocalNotifications.createChannel({
        id: CHANNEL_ID,
        name: 'Mola uyarıları',
        description: 'Mola saati, son 2 dakika ve süre doldu uyarıları',
        importance: 5,
        vibration: true
      });
      this.channelReady = true;
    }
    await LocalNotifications.cancel({ notifications: ALERT_IDS.map((id) => ({ id })) });
    if (!alerts.length) return;
    await LocalNotifications.schedule({
      notifications: alerts.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        channelId: CHANNEL_ID,
        schedule: { at: a.at, allowWhileIdle: true }
      }))
    });
  }
}

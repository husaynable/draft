import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom } from 'rxjs';
import { AuthService, UserIdentifier } from './auth.service';
import type { VapidPublicKeyResponse } from '../../server/routes/api/v1/notifications/vapid-public-key';

const STORAGE_NOTIFICATIONS_ENABLED = 'draft_notifications_enabled';
const STORAGE_SOUND_ENABLED = 'draft_sound_enabled';
const TOAST_TTL_MS = 8000;

export interface RealtimePickRecord {
  id: number;
  owner: string;
  player: string;
  club: string;
  position: string;
  price: number;
  gameweek: number;
}

export interface PickToast {
  id: number;
  owner: 'hus' | 'saidhus';
  ownerDisplayName: string;
  player: string;
  club: string;
  position: string;
  price: number;
  isDraftComplete: boolean;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

@Injectable({
  providedIn: 'root',
})
export class NotificationService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private swRegistration: ServiceWorkerRegistration | null = null;
  private vapidPublicKey: string | null = null;
  private vapidLoaded = false;
  private readonly notifiedPickIds = new Set<number>();
  private readonly toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

  readonly permission = signal<NotificationPermission | 'unsupported'>(this.readInitialPermission());
  readonly notificationsEnabled = signal<boolean>(this.readBooleanPref(STORAGE_NOTIFICATIONS_ENABLED, false));
  readonly soundEnabled = signal<boolean>(this.readBooleanPref(STORAGE_SOUND_ENABLED, true));
  readonly isPushSupported = signal<boolean>(this.detectPushSupport());
  readonly isPushConfigured = signal<boolean>(false);
  readonly isPushSubscribed = signal<boolean>(false);
  readonly busy = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly toasts = signal<PickToast[]>([]);

  readonly isActive = computed(
    () => this.permission() === 'granted' && this.notificationsEnabled(),
  );

  private readInitialPermission(): NotificationPermission | 'unsupported' {
    if (!this.isBrowser || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  }

  private detectPushSupport(): boolean {
    return (
      this.isBrowser &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      typeof Notification !== 'undefined'
    );
  }

  private readBooleanPref(key: string, defaultValue: boolean): boolean {
    if (!this.isBrowser) return defaultValue;
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    return raw === 'true';
  }

  async syncForUser(user: UserIdentifier): Promise<void> {
    if (!this.isBrowser) return;

    this.permission.set(this.readInitialPermission());

    if (!user) {
      this.clearAllToasts();
      return;
    }

    await this.loadVapidKey();

    if (!this.isPushSupported()) {
      return;
    }

    try {
      const registration = await this.ensureServiceWorker();
      if (!registration) return;

      const existingSubscription = await registration.pushManager.getSubscription();
      if (existingSubscription) {
        if (this.permission() === 'granted' && this.notificationsEnabled()) {
          await this.saveSubscriptionToServer(user, existingSubscription);
          this.isPushSubscribed.set(true);
        } else {
          this.isPushSubscribed.set(false);
        }
      } else if (
        this.permission() === 'granted' &&
        this.notificationsEnabled() &&
        this.isPushConfigured() &&
        this.vapidPublicKey
      ) {
        await this.subscribePush(user, registration);
      } else {
        this.isPushSubscribed.set(false);
      }
    } catch (err) {
      console.error('Error syncing push notifications:', err);
    }
  }

  async enableNotifications(): Promise<void> {
    if (!this.isBrowser) return;

    this.error.set(null);

    if (typeof Notification === 'undefined') {
      this.permission.set('unsupported');
      this.error.set('Браузер не поддерживает уведомления');
      return;
    }

    this.busy.set(true);
    try {
      let currentPermission = Notification.permission;
      if (currentPermission === 'default') {
        currentPermission = await Notification.requestPermission();
      }
      this.permission.set(currentPermission);

      if (currentPermission !== 'granted') {
        this.notificationsEnabled.set(false);
        localStorage.setItem(STORAGE_NOTIFICATIONS_ENABLED, 'false');
        this.error.set('Разрешите уведомления в настройках браузера');
        return;
      }

      this.notificationsEnabled.set(true);
      localStorage.setItem(STORAGE_NOTIFICATIONS_ENABLED, 'true');

      const user = this.authService.currentUser();
      await this.loadVapidKey();

      if (user && this.isPushSupported() && this.isPushConfigured() && this.vapidPublicKey) {
        const registration = await this.ensureServiceWorker();
        if (registration) {
          await this.subscribePush(user, registration);
        }
      }
    } catch (err) {
      console.error('Failed to enable notifications:', err);
      this.error.set('Не удалось подключить уведомления');
    } finally {
      this.busy.set(false);
    }
  }

  async disableNotifications(): Promise<void> {
    if (!this.isBrowser) return;

    this.error.set(null);
    this.busy.set(true);
    try {
      this.notificationsEnabled.set(false);
      localStorage.setItem(STORAGE_NOTIFICATIONS_ENABLED, 'false');

      await this.unsubscribePush();
    } catch (err) {
      console.error('Failed to disable notifications:', err);
      this.error.set('Не удалось отключить Push-подписку');
    } finally {
      this.busy.set(false);
    }
  }

  async unsubscribeOnLogout(): Promise<void> {
    if (!this.isBrowser) return;
    this.clearAllToasts();
    try {
      await this.unsubscribePush();
    } catch (err) {
      console.error('Failed to remove push subscription on logout:', err);
    }
  }

  toggleSound(): void {
    const next = !this.soundEnabled();
    this.soundEnabled.set(next);
    if (this.isBrowser) {
      localStorage.setItem(STORAGE_SOUND_ENABLED, String(next));
      if (next) {
        this.playChime();
      }
    }
  }

  notifyOpponentPick(pick: RealtimePickRecord, isDraftComplete: boolean): void {
    if (!this.isBrowser) return;

    const currentUser = this.authService.currentUser();
    if (!currentUser) return;

    const pickOwner = pick.owner?.toLowerCase();
    if (pickOwner !== 'hus' && pickOwner !== 'saidhus') return;
    if (pickOwner === currentUser.toLowerCase()) return;

    if (this.notifiedPickIds.has(pick.id)) return;
    this.notifiedPickIds.add(pick.id);

    const ownerDisplayName = pickOwner === 'hus' ? 'Хусайн' : 'Сайд-Хусайн';

    const toast: PickToast = {
      id: pick.id,
      owner: pickOwner,
      ownerDisplayName,
      player: pick.player,
      club: pick.club,
      position: pick.position,
      price: pick.price,
      isDraftComplete,
    };

    this.toasts.update((list) => [toast, ...list.filter((item) => item.id !== toast.id)].slice(0, 3));

    const timer = setTimeout(() => {
      this.dismissToast(toast.id);
    }, TOAST_TTL_MS);
    this.toastTimers.set(toast.id, timer);

    if (this.soundEnabled()) {
      this.playChime();
    }

    const isTabBackgrounded =
      document.visibilityState !== 'visible' || (typeof document.hasFocus === 'function' && !document.hasFocus());

    if (this.isActive() && isTabBackgrounded && !this.isPushSubscribed()) {
      this.showBrowserNotification(toast);
    }
  }

  dismissToast(id: number): void {
    const timer = this.toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.toastTimers.delete(id);
    }
    this.toasts.update((list) => list.filter((item) => item.id !== id));
  }

  private clearAllToasts(): void {
    for (const timer of this.toastTimers.values()) {
      clearTimeout(timer);
    }
    this.toastTimers.clear();
    this.toasts.set([]);
  }

  private showBrowserNotification(toast: PickToast): void {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
      return;
    }

    const title = toast.isDraftComplete
      ? `${toast.ownerDisplayName} завершил драфт!`
      : `${toast.ownerDisplayName} сделал пик — ваша очередь!`;
    const body = `${toast.player} (${toast.club}, ${toast.position}) — £${toast.price}m`;
    const options: NotificationOptions = {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: `draft-pick-${toast.id}`,
    };

    if (this.swRegistration?.showNotification) {
      void this.swRegistration.showNotification(title, {
        ...options,
        data: { url: '/draft' },
      });
      return;
    }

    try {
      const notification = new Notification(title, options);
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch (err) {
      console.error('Failed to display browser notification:', err);
    }
  }

  private playChime(): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const playTone = (frequency: number, startTime: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(frequency, startTime);
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.exponentialRampToValueAtTime(0.08, startTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      playTone(587.33, now, 0.16);
      playTone(880, now + 0.12, 0.24);

      setTimeout(() => {
        void ctx.close();
      }, 500);
    } catch {
      // Ignore autoplay/AudioContext restrictions when tab hasn't interacted yet
    }
  }

  private async loadVapidKey(): Promise<void> {
    if (this.vapidLoaded) return;
    try {
      const response = await lastValueFrom(
        this.http.get<VapidPublicKeyResponse>('/api/v1/notifications/vapid-public-key'),
      );
      this.vapidLoaded = true;
      this.isPushConfigured.set(Boolean(response?.enabled && response?.publicKey));
      this.vapidPublicKey = response?.publicKey || null;
    } catch (err) {
      console.error('Failed to load VAPID public key:', err);
    }
  }

  private async ensureServiceWorker(): Promise<ServiceWorkerRegistration | null> {
    if (!this.isBrowser || !('serviceWorker' in navigator)) {
      return null;
    }
    if (this.swRegistration) {
      return this.swRegistration;
    }
    try {
      this.swRegistration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      return this.swRegistration;
    } catch (err) {
      console.error('Failed to register service worker:', err);
      return null;
    }
  }

  private async subscribePush(
    owner: 'hus' | 'saidhus',
    registration: ServiceWorkerRegistration,
  ): Promise<void> {
    if (!this.vapidPublicKey) return;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(this.vapidPublicKey),
      });
    }

    await this.saveSubscriptionToServer(owner, subscription);
    this.isPushSubscribed.set(true);
  }

  private async saveSubscriptionToServer(
    owner: 'hus' | 'saidhus',
    subscription: PushSubscription,
  ): Promise<void> {
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.['p256dh'] || !json.keys?.['auth']) {
      return;
    }

    await lastValueFrom(
      this.http.post('/api/v1/notifications/subscribe', {
        owner,
        subscription: {
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys['p256dh'],
            auth: json.keys['auth'],
          },
        },
      }),
    );
  }

  private async unsubscribePush(): Promise<void> {
    if (!this.isPushSupported()) {
      this.isPushSubscribed.set(false);
      return;
    }

    const registration = this.swRegistration || (await navigator.serviceWorker.getRegistration('/'));
    const subscription = await registration?.pushManager.getSubscription();

    if (subscription) {
      const endpoint = subscription.endpoint;
      try {
        await lastValueFrom(
          this.http.post('/api/v1/notifications/unsubscribe', { endpoint }),
        );
      } catch (err) {
        console.error('Failed to remove push subscription from server:', err);
      }
      await subscription.unsubscribe();
    }

    this.isPushSubscribed.set(false);
  }
}

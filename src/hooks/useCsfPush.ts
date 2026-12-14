'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

export type CsfPushState = {
  supported: boolean;
  /** Clé publique VAPID absente : l'activation échouerait, on le dit d'emblée. */
  configured: boolean;
  subscribed: boolean;
  loading: boolean;
  error: string | null;
  /** iPhone/iPad : Safari n'expose le push qu'une fois le site installé. */
  needsInstall: boolean;
  blocked: boolean;
};

function urlBase64ToArrayBuffer(value: string): ArrayBuffer {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes.buffer;
}

function isStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

async function currentSubscription() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export function useCsfPush() {
  const [state, setState] = useState<CsfPushState>({
    supported: false,
    configured: Boolean(VAPID_PUBLIC_KEY),
    subscribed: false,
    loading: true,
    error: null,
    needsInstall: false,
    blocked: false,
  });

  useEffect(() => {
    const supported =
      typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
    const needsInstall = isIos() && !isStandalone();

    if (!supported) {
      setState({
        supported: false,
        configured: Boolean(VAPID_PUBLIC_KEY),
        subscribed: false,
        loading: false,
        error: null,
        needsInstall,
        blocked: false,
      });
      return;
    }

    let cancelled = false;
    currentSubscription()
      .then((subscription) => {
        if (cancelled) return;
        setState({
          supported: true,
          configured: Boolean(VAPID_PUBLIC_KEY),
          subscribed: Boolean(subscription),
          loading: false,
          error: null,
          needsInstall,
          blocked: Notification.permission === 'denied',
        });
      })
      .catch(() => {
        if (!cancelled) setState((s) => ({ ...s, supported: true, loading: false, needsInstall }));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const subscribe = useCallback(async () => {
    if (!VAPID_PUBLIC_KEY) throw new Error('Les notifications ne sont pas encore configurées sur ce déploiement.');
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Autorisation refusée. Réactivez les notifications dans les réglages du navigateur.');

      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToArrayBuffer(VAPID_PUBLIC_KEY),
        }));

      const { error } = await supabase.rpc('csf_push_subscribe', {
        p_subscription: subscription.toJSON(),
        p_user_agent: navigator.userAgent,
      });
      if (error) throw new Error(error.message);

      setState({
        supported: true,
        configured: true,
        subscribed: true,
        loading: false,
        error: null,
        needsInstall: false,
        blocked: false,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Activation impossible.';
      setState((s) => ({ ...s, loading: false, error: message, blocked: Notification.permission === 'denied' }));
      throw error;
    }
  }, []);

  const unsubscribe = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const subscription = await currentSubscription();
      if (subscription) {
        await supabase.rpc('csf_push_unsubscribe', { p_endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      setState((s) => ({ ...s, subscribed: false, loading: false, error: null }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Désactivation impossible.';
      setState((s) => ({ ...s, loading: false, error: message }));
      throw error;
    }
  }, []);

  return { ...state, subscribe, unsubscribe };
}

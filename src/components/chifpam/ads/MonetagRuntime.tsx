'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const CONSENT_KEY = 'chifpam.ads.consent';
const EXCLUDED = ['/client/finance', '/client/profile', '/client/settings', '/client/checkout'];

function connectionAllowsAds() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData) return false;
  return !['slow-2g', '2g'].includes(connection?.effectiveType ?? '');
}

export function MonetagRuntime() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname.startsWith('/client/')) return;
    if (EXCLUDED.some((prefix) => pathname.startsWith(prefix))) return;

    let injected = false;
    const inject = () => {
      if (injected || localStorage.getItem(CONSENT_KEY) !== 'granted') return;
      if (!connectionAllowsAds()) return;
      if ((window as Window & { __chifpamPopunder?: boolean }).__chifpamPopunder) return;
      injected = true;
      (window as Window & { __chifpamPopunder?: boolean }).__chifpamPopunder = true;
      const script = document.createElement('script');
      script.dataset.zone = '12502645';
      script.src = 'https://al5sm.com/tag.min.js';
      script.async = true;
      document.body.appendChild(script);
    };

    const timer = window.setTimeout(inject, 6000);
    window.addEventListener('chifpam-ads-consent', inject);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('chifpam-ads-consent', inject);
    };
  }, [pathname]);

  return null;
}

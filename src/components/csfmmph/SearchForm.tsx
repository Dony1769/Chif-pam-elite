'use client';

import { Loader2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useTransition } from 'react';

/**
 * Formulaire de recherche/filtre : met à jour l'URL sans rechargement de page.
 * Les champs vides sont retirés de la requête.
 */
export function SearchForm({
  children,
  className,
  base,
  submitLabel,
}: {
  children: React.ReactNode;
  className?: string;
  base?: Record<string, string>;
  submitLabel?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const params = new URLSearchParams(base ?? {});
    data.forEach((value, key) => {
      const text = String(value).trim();
      if (text) params.set(key, text);
      else params.delete(key);
    });
    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname));
  }

  return (
    <form
      className={className}
      onSubmit={onSubmit}
      data-pending={pending ? 'true' : undefined}
      role="search"
    >
      {children}
      {submitLabel ? <span className="csf-sr-only">{pending ? 'Recherche en cours' : submitLabel}</span> : null}
      {pending ? <Loader2 size={15} className="csf-spin csf-search__spin" aria-hidden /> : null}
    </form>
  );
}

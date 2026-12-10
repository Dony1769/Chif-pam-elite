import Link from 'next/link';
import { CsfEmblem } from '@/components/csfmmph/CsfEmblem';

export default function CsfNotFound() {
  return (
    <section className="csf-not-found">
      <div className="csf-not-found__seal" aria-hidden>
        <CsfEmblem size={96} />
      </div>
      <div className="csf-kicker">Page introuvable</div>
      <h1 className="csf-h1">Cette page n’a pas encore écrit son histoire.</h1>
      <p className="csf-lead">
        Le lien est peut-être ancien, ou la page a changé de saison. Revenez au livre officiel de la
        CSFMMPH pour retrouver les championnats, les players et les archives.
      </p>
      <div className="csf-actions">
        <Link href="/csfmmph" className="csf-btn csf-btn--gold">Retour à l’accueil</Link>
        <Link href="/csfmmph/championships" className="csf-btn csf-btn--ghost">Voir les championnats</Link>
      </div>
    </section>
  );
}

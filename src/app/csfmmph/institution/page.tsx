import type { Metadata } from 'next';
import Link from 'next/link';
import { JsonLd } from '@/components/csfmmph/JsonLd';
import { PageHero } from '@/components/csfmmph/PageHero';
import { SectionHead } from '@/components/csfmmph/ui';
import { CSF_EXPANSION, CSF_NAME } from '@/lib/csfmmph/institution';
import { csfBreadcrumbNode, csfGraph, csfWebPageNode } from '@/lib/csfmmph/structured-data';
import { getPlatformStats } from '@/server/csfmmph/home';

const TITLE = 'CSFMMPH : signification, missions et compétitions officielles';
const DESCRIPTION =
  'CSFMMPH signifie Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti. Mandat, championnats permanents, classements vérifiés et archives sportives.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/csfmmph/institution' },
  openGraph: { type: 'article', url: '/csfmmph/institution', title: TITLE, description: DESCRIPTION },
};

const PILLARS = [
  {
    index: '01',
    title: 'Organiser',
    text: 'Des championnats permanents, des formats vérifiés et des calendriers générés pour durer. Chaque compétition a un règlement, une capacité et un déroulé connus à l’avance.',
    href: '/csfmmph/championships',
    cta: 'Voir les championnats',
  },
  {
    index: '02',
    title: 'Vérifier',
    text: 'Un classement ne compte que des résultats validés. La saisie, la validation et la publication sont séparées, et chaque opération sensible est contrôlée côté serveur.',
    href: '/csfmmph/players',
    cta: 'Voir les players',
  },
  {
    index: '03',
    title: 'Conserver',
    text: 'Une saison close devient une archive figée : podium, classement final et statistiques restent consultables, saison après saison, sans réécriture.',
    href: '/csfmmph/records',
    cta: 'Ouvrir le livre des records',
  },
] as const;

const FAQ = [
  {
    q: 'Que signifie CSFMMPH ?',
    a: 'CSFMMPH est l’acronyme de Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti. C’est le nom de la fédération numérique qui organise le football compétitif FC Mobile de la communauté.',
  },
  {
    q: 'CSFMMPH est-elle une fédération officielle du jeu ?',
    a: 'Non. CSFMMPH est une communauté compétitive indépendante : elle n’est ni éditée ni supervisée par l’éditeur de FC Mobile. Les compétitions sont organisées par la communauté, avec ses propres règlements et sa propre validation des résultats.',
  },
  {
    q: 'Sur quel jeu les compétitions sont-elles jouées ?',
    a: 'Uniquement sur FC Mobile, sur mobile. Chaque championnat précise son format : ligue permanente, phase de groupes avec élimination directe, ou coupe hors cycle.',
  },
  {
    q: 'Comment devenir player de la CSFMMPH ?',
    a: 'Il faut créer un profil player, qui devient une identité permanente. L’inscription à une compétition est une démarche distincte : on rejoint ensuite un championnat en tant que participant, avec son propre écusson.',
  },
  {
    q: 'Comment les classements sont-ils calculés ?',
    a: 'Uniquement à partir des résultats validés. Les matchs saisis mais non validés n’entrent dans aucun classement. En cas d’égalité, les règles de départage du championnat s’appliquent, dans un ordre publié.',
  },
  {
    q: 'Que deviennent les saisons terminées ?',
    a: 'Elles sont clôturées de façon transactionnelle puis archivées. Le podium, le classement final et les statistiques sont figés et restent consultables définitivement dans le palmarès, le Hall of Fame et le livre des records.',
  },
] as const;

export default async function InstitutionPage() {
  const stats = await getPlatformStats();

  const jsonLd = csfGraph([
    csfWebPageNode({ path: '/csfmmph/institution', name: TITLE, description: DESCRIPTION }),
    csfBreadcrumbNode([
      { name: CSF_NAME, path: '/csfmmph' },
      { name: 'Institution', path: '/csfmmph/institution' },
    ]),
    {
      '@type': 'FAQPage',
      '@id': 'https://www.chifpam.com/csfmmph/institution#faq',
      mainEntity: FAQ.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
  ]);

  return (
    <>
      <JsonLd data={jsonLd} />

      <PageHero
        eyebrow="L’institution"
        title="CSFMMPH, en toutes lettres."
        description="Communauté Sakalakawèl de FC Mobile des meilleurs players d’Haïti. Une fédération numérique indépendante qui organise, vérifie et conserve le football compétitif FC Mobile de la communauté haïtienne."
        breadcrumbs={[{ label: 'Institution' }]}
      />

      <section className="csf-section" id="nom">
        <SectionHead kicker="Le nom" title="Ce que signifie CSFMMPH" />
        <p className="csf-lead">
          <strong>{CSF_NAME}</strong> est l’acronyme de <strong>{CSF_EXPANSION}</strong>. La
          communauté a choisi de se doter d’une institution : des compétitions encadrées, des
          résultats vérifiés et une mémoire qui ne s’efface pas.
        </p>
        <section className="csf-manifesto">
          <span className="csf-manifesto__quote" aria-hidden>“</span>
          <blockquote>
            Un nom, un mandat, une mémoire.<br />
            <em>Rien ne s’efface.</em>
          </blockquote>
          <div className="csf-manifesto__sign">— La direction CSFMMPH</div>
        </section>
        <div className="csf-grid" data-reveal="up">
          <article className="csf-card">
            <h3 className="csf-card-title">Une communauté, pas un éditeur</h3>
            <p className="csf-card-text">
              CSFMMPH rassemble des players de FC Mobile autour d’une compétition encadrée. La
              communauté définit ses formats, publie ses règlements et valide ses résultats ; elle
              ne représente pas l’éditeur du jeu.
            </p>
          </article>
          <article className="csf-card">
            <h3 className="csf-card-title">Un championnat qui dure</h3>
            <p className="csf-card-text">
              Les ligues nationales, la Ligue des Champions et les coupes hors cycle se succèdent
              sans remise à zéro. Une saison en remplace une autre, elle ne l’efface pas.
            </p>
          </article>
          <article className="csf-card">
            <h3 className="csf-card-title">Une mémoire vérifiable</h3>
            <p className="csf-card-text">
              Chaque titre, chaque record et chaque podium renvoie à des matchs validés. Le
              palmarès n’est pas un récit : c’est l’état du registre.
            </p>
          </article>
        </div>
      </section>

      <section className="csf-section" id="mandat">
        <SectionHead kicker="Le mandat" title="Organiser, vérifier, conserver" />
        <div className="csf-pillar-grid">
          {PILLARS.map((pillar) => (
            <Link key={pillar.index} href={pillar.href} className="csf-pillar">
              <span className="csf-pillar__index">{pillar.index}</span>
              <div className="csf-pillar__body">
                <h3>{pillar.title}</h3>
                <p>{pillar.text}</p>
                <span className="csf-pillar__cta">{pillar.cta} <span aria-hidden>→</span></span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="csf-section" id="chiffres">
        <SectionHead kicker="L’état du registre" title="Les chiffres, à l’instant" />
        <div className="csf-institution-figures">
          <div className="csf-kpi"><b className="csf-kpi__value">{stats.members}</b><span className="csf-kpi__label">Players actifs</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{stats.championships}</b><span className="csf-kpi__label">Championnats</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{stats.matches}</b><span className="csf-kpi__label">Matchs validés</span></div>
          <div className="csf-kpi"><b className="csf-kpi__value">{stats.seasons}</b><span className="csf-kpi__label">Saisons archivées</span></div>
        </div>
        <p className="csf-small csf-muted">
          Compteurs issus du registre public de la CSFMMPH. Seuls les matchs validés et les saisons
          closes y figurent.
        </p>
      </section>

      <section className="csf-section" id="faq">
        <SectionHead kicker="Questions fréquentes" title="Ce qu’il faut savoir avant d’entrer" />
        <div className="csf-grid">
          {FAQ.map((item) => (
            <article key={item.q} className="csf-card">
              <h3 className="csf-card-title">{item.q}</h3>
              <p className="csf-card-text">{item.a}</p>
            </article>
          ))}
        </div>
        <div className="csf-actions">
          <Link href="/csfmmph/register" className="csf-btn csf-btn--gold">Créer mon profil</Link>
          <Link href="/csfmmph/championships" className="csf-btn csf-btn--ghost">Voir les championnats</Link>
        </div>
      </section>
    </>
  );
}

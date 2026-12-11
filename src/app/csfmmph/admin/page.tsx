import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Empty, SectionHead, StatusBadge, formatDate } from '@/components/csfmmph/ui';
import type { CsfChampionship, CsfSeason } from '@/lib/csfmmph/types';
import { csfServerClient } from '@/server/csfmmph/client';
import { requireCsfMember } from '@/server/csfmmph/session';
import {
  createFormatAction,
  grantRoleAction,
  inductHallOfFameAction,
  revokeRoleAction,
  saveAnnouncementAction,
} from '../actions';
import { createChampionshipV2Action, createSeasonV2Action } from '../competition-actions';

export const metadata: Metadata = { title: 'Administration', robots: { index: false, follow: false, nocache: true } };

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { ok, error } = await searchParams;
  const session = await requireCsfMember();
  if (!session.isStaff && session.championshipIds.length === 0) {
    redirect('/csfmmph/dashboard?error=droits');
  }

  const supabase = await csfServerClient();
  const [
    { data: championships }, { data: formats }, { data: versions }, { data: seasons },
    { data: assignments }, { data: assignmentHistory }, { data: audit }, { data: members }, { data: pending },
    { data: announcements },
  ] = await Promise.all([
    supabase.from('csf_championships').select('*').order('name'),
    supabase.from('csf_championship_formats').select('*').order('name'),
    supabase.from('csf_format_versions').select('*').order('version', { ascending: false }),
    supabase.from('csf_seasons').select('*').order('created_at', { ascending: false }),
    supabase.from('csf_admin_assignments').select('*, csf_members(nickname, community_code)').is('revoked_at', null).order('granted_at', { ascending: false }),
    supabase.from('csf_admin_assignments').select('*, csf_members(nickname, community_code)').not('revoked_at', 'is', null).order('revoked_at', { ascending: false }).limit(20),
    supabase.from('csf_audit_logs').select('*').order('created_at', { ascending: false }).limit(25),
    supabase.from('csf_members').select('*').eq('status', 'active').order('nickname'),
    supabase.from('csf_matches').select('*, csf_seasons(label)').in('status', ['submitted', 'disputed']).limit(20),
    supabase.from('csf_announcements').select('*').order('created_at', { ascending: false }).limit(10),
  ]);

  const championshipList = (championships ?? []) as CsfChampionship[];
  const seasonList = (seasons ?? []) as CsfSeason[];
  const activePrincipals = (assignments ?? []).filter((assignment) => assignment.role === 'principal').length;
  const visibleChampionships = session.isPrincipal
    ? championshipList
    : championshipList.filter((c) => session.championshipIds.includes(c.id));

  return (
    <>
      <section className="csf-hero csf-hero--compact">
        <div className="csf-spread">
          <div>
            <div className="csf-kicker">Administration</div>
            <h1 className="csf-h1">Direction CSFMMPH</h1>
            <p className="csf-small csf-muted">
              {session.isPrincipal ? 'ADM principal' : session.isCouncil ? 'ADM du conseil' : 'ADM de championnat'}
              {' · '}{session.member.nickname}
            </p>
          </div>
          <div className="csf-row">
            {session.isPrincipal || session.championshipIds.length > 0 ? <Link href="/csfmmph/admin/applications" className="csf-btn csf-btn--ghost csf-btn--sm">Candidatures</Link> : null}
            {session.isPrincipal ? <Link href="/csfmmph/admin/qualifications" className="csf-btn csf-btn--ghost csf-btn--sm">Qualifications</Link> : null}
            {session.isPrincipal && activePrincipals < 2 ? <Link href="/csfmmph/admin/bootstrap" className="csf-btn csf-btn--ghost csf-btn--sm">2e ADM principal</Link> : null}
            {session.isPrincipal ? <Link href="/csfmmph/admin/formats" className="csf-btn csf-btn--ghost csf-btn--sm">Formats</Link> : null}
            <Link href="/csfmmph" className="csf-btn csf-btn--ghost">Retour au site</Link>
          </div>
        </div>
      </section>

      {ok ? <div className="csf-alert csf-alert--success">{ok === '1' ? 'Opération enregistrée.' : ok}</div> : null}
      {error ? <div className="csf-alert csf-alert--error">{error}</div> : null}

      {session.isPrincipal ? (
        <div className="csf-grid csf-grid--2">
          <section className="csf-section">
            <SectionHead kicker="Championnats" title="Créer un championnat permanent" />
            <form className="csf-card csf-form" action={createChampionshipV2Action}>
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="slug">Identifiant (slug)</label>
                  <input className="csf-input" id="slug" name="slug" required pattern="[a-z0-9-]{3,60}" placeholder="csfmmph-ligue-1" />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="shortName">Nom court</label>
                  <input className="csf-input" id="shortName" name="shortName" maxLength={20} />
                </div>
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="name">Nom officiel</label>
                <input className="csf-input" id="name" name="name" required maxLength={120} />
              </div>
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="kind">Catégorie</label>
                  <select className="csf-select" id="kind" name="kind" defaultValue="league">
                    <option value="league">Championnat</option>
                    <option value="cup">Coupe</option>
                    <option value="special">Compétition spéciale</option>
                  </select>
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="tier">Niveau</label>
                  <input className="csf-input" id="tier" name="tier" type="number" min={1} max={10} placeholder="1" />
                </div>
                <label className="csf-check"><input type="checkbox" name="isPermanent" defaultChecked /> Championnat permanent</label>
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="description">Description</label>
                <textarea className="csf-textarea" id="description" name="description" maxLength={600} />
              </div>
              <button className="csf-btn csf-btn--gold" type="submit">Créer le championnat</button>
            </form>
            <div className="csf-row" style={{ marginTop: 10 }}>
              <Link className="csf-btn csf-btn--ghost csf-btn--sm" href="/csfmmph/admin/formats">Constructeur multi-phases</Link>
              <Link className="csf-btn csf-btn--ghost csf-btn--sm" href="/csfmmph/admin/clubs">Catalogue des clubs</Link>
            </div>
          </section>

          <section className="csf-section">
            <SectionHead kicker="Formats" title="Créer un format officiel" />
            <form className="csf-card csf-form" action={createFormatAction}>
              <div className="csf-field">
                <label className="csf-label" htmlFor="formatName">Nom du format</label>
                <input className="csf-input" id="formatName" name="name" required maxLength={80} />
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="kind">Type</label>
                <select className="csf-select" id="kind" name="kind" defaultValue="league_single">
                  <option value="league_single">Championnat aller simple</option>
                  <option value="league_double">Championnat aller-retour</option>
                  <option value="knockout_single">Élimination directe</option>
                  <option value="groups">Phase de groupes</option>
                  <option value="groups_knockout">Groupes puis éliminations</option>
                </select>
              </div>
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="pointsWin">Points victoire</label>
                  <input className="csf-input" id="pointsWin" name="pointsWin" type="number" min={0} defaultValue={3} />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="pointsDraw">Points nul</label>
                  <input className="csf-input" id="pointsDraw" name="pointsDraw" type="number" min={0} defaultValue={1} />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="pointsLoss">Points défaite</label>
                  <input className="csf-input" id="pointsLoss" name="pointsLoss" type="number" min={0} defaultValue={0} />
                </div>
              </div>
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="groups">Groupes</label>
                  <input className="csf-input" id="groups" name="groups" type="number" min={2} defaultValue={2} />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="qualifiers">Qualifiés / groupe</label>
                  <input className="csf-input" id="qualifiers" name="qualifiers" type="number" min={1} max={2} defaultValue={2} />
                </div>
              </div>
              <label className="csf-check">
                <input type="checkbox" name="allowByes" defaultChecked />
                Autoriser les exemptions en élimination directe
              </label>
              <button className="csf-btn csf-btn--gold" type="submit">Créer le format</button>
            </form>
          </section>

          <section className="csf-section">
            <SectionHead kicker="Saisons" title="Créer une saison" />
            <form className="csf-card csf-form" action={createSeasonV2Action}>
              <div className="csf-field">
                <label className="csf-label" htmlFor="championshipId">Championnat</label>
                <select className="csf-select" id="championshipId" name="championshipId" required>
                  {championshipList.map((championship) => (
                    <option key={championship.id} value={championship.id}>{championship.name}</option>
                  ))}
                </select>
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="formatVersionId">Format</label>
                <select className="csf-select" id="formatVersionId" name="formatVersionId" required>
                  {(versions ?? []).map((version) => {
                    const format = (formats ?? []).find((f) => f.id === version.format_id);
                    return (
                      <option key={version.id} value={version.id}>
                        {format?.name ?? 'Format'} · v{version.version}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="label">Nom de la saison</label>
                  <input className="csf-input" id="label" name="label" required placeholder="2026" maxLength={20} />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="startDate">Début</label>
                  <input className="csf-input" id="startDate" name="startDate" type="date" />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="endDate">Fin</label>
                  <input className="csf-input" id="endDate" name="endDate" type="date" />
                </div>
              </div>
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="editionNo">Édition</label>
                  <input className="csf-input" id="editionNo" name="editionNo" maxLength={20} placeholder="2026" />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="minParticipants">Minimum</label>
                  <input className="csf-input" id="minParticipants" name="minParticipants" type="number" min={2} defaultValue={2} />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="maxParticipants">Maximum</label>
                  <input className="csf-input" id="maxParticipants" name="maxParticipants" type="number" min={2} placeholder="64" />
                </div>
              </div>
              <div className="csf-row">
                <label className="csf-check"><input type="checkbox" name="teamSelection" defaultChecked /> Sélection de club obligatoire</label>
                <label className="csf-check"><input type="checkbox" name="waitlist" defaultChecked /> Liste d’attente</label>
                <label className="csf-check"><input type="checkbox" name="duplicateClubs" /> Clubs dupliqués autorisés</label>
                <label className="csf-check"><input type="checkbox" name="requiresApproval" defaultChecked /> Validation ADM requise</label>
                <label className="csf-check"><input type="checkbox" name="autoAccept" /> Acceptation automatique</label>
              </div>
              <button className="csf-btn csf-btn--gold" type="submit">Créer la saison</button>
            </form>
          </section>

          <section className="csf-section">
            <SectionHead kicker="Conseil" title="Nommer un administrateur" />
            <form className="csf-card csf-form" action={grantRoleAction}>
              <div className="csf-field">
                <label className="csf-label" htmlFor="memberId">Membre</label>
                <select className="csf-select" id="memberId" name="memberId" required>
                  {(members ?? []).map((member) => (
                    <option key={member.id} value={member.id}>{member.nickname} · {member.community_code}</option>
                  ))}
                </select>
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="role">Rôle</label>
                <select className="csf-select" id="role" name="role" defaultValue="council">
                  <option value="council">ADM du conseil</option>
                  <option value="championship">ADM de championnat</option>
                  {activePrincipals < 2 ? <option value="principal">ADM principal</option> : null}
                </select>
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="championshipIdRole">Championnat (si ADM de championnat)</label>
                <select className="csf-select" id="championshipIdRole" name="championshipId">
                  <option value="">—</option>
                  {championshipList.map((championship) => (
                    <option key={championship.id} value={championship.id}>{championship.name}</option>
                  ))}
                </select>
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="note">Note</label>
                <input className="csf-input" id="note" name="note" maxLength={200} />
              </div>
              <button className="csf-btn csf-btn--gold" type="submit">Nommer</button>
            </form>
          </section>

          <section className="csf-section">
            <SectionHead kicker="Publications" title="Publier une actualité" />
            <form className="csf-card csf-form" action={saveAnnouncementAction}>
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="newsSlug">Slug</label>
                  <input className="csf-input" id="newsSlug" name="slug" required pattern="[a-z0-9-]{3,80}" />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="category">Catégorie</label>
                  <select className="csf-select" id="category" name="category" defaultValue="official">
                    <option value="official">Officiel</option>
                    <option value="competition">Compétition</option>
                    <option value="result">Résultat</option>
                    <option value="champion">Champion</option>
                    <option value="rules">Règlement</option>
                  </select>
                </div>
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="newsTitle">Titre</label>
                <input className="csf-input" id="newsTitle" name="title" required maxLength={140} />
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="excerpt">Chapeau</label>
                <input className="csf-input" id="excerpt" name="excerpt" maxLength={240} />
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="body">Contenu</label>
                <textarea className="csf-textarea" id="body" name="body" required />
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="status">Statut</label>
                <select className="csf-select" id="status" name="status" defaultValue="draft">
                  <option value="draft">Brouillon</option>
                  <option value="published">Publié</option>
                </select>
              </div>
              <button className="csf-btn csf-btn--gold" type="submit">Enregistrer</button>
            </form>
          </section>

          <section className="csf-section">
            <SectionHead kicker="Hall of Fame" title="Introniser un membre" />
            <form className="csf-card csf-form" action={inductHallOfFameAction}>
              <div className="csf-field">
                <label className="csf-label" htmlFor="hofMember">Membre</label>
                <select className="csf-select" id="hofMember" name="memberId" required>
                  {(members ?? []).map((member) => (
                    <option key={member.id} value={member.id}>{member.nickname} · {member.community_code}</option>
                  ))}
                </select>
              </div>
              <div className="csf-form-row">
                <div className="csf-field">
                  <label className="csf-label" htmlFor="hofCategory">Catégorie</label>
                  <input className="csf-input" id="hofCategory" name="category" defaultValue="Légende" maxLength={60} />
                </div>
                <div className="csf-field">
                  <label className="csf-label" htmlFor="year">Année</label>
                  <input className="csf-input" id="year" name="year" type="number" min={2020} max={2100} defaultValue={new Date().getFullYear()} />
                </div>
              </div>
              <div className="csf-field">
                <label className="csf-label" htmlFor="justification">Justification</label>
                <textarea className="csf-textarea" id="justification" name="justification" required maxLength={600} />
              </div>
              <button className="csf-btn csf-btn--gold" type="submit">Introniser</button>
            </form>
          </section>
        </div>
      ) : null}

      <section className="csf-section">
        <SectionHead kicker="Supervision" title="Championnats et saisies en attente" />
        {visibleChampionships.length === 0 ? (
          <Empty>Aucun championnat ne vous est attribué.</Empty>
        ) : (
          <div className="csf-grid">
            {visibleChampionships.map((championship) => {
              const championshipSeasons = seasonList.filter((season) => season.championship_id === championship.id);
              return (
                <div key={championship.id} className="csf-card">
                  <div className="csf-card-head">
                    <h3 className="csf-card-title">{championship.name}</h3>
                    <StatusBadge status={championship.status} />
                  </div>
                  <p className="csf-card-text">{championshipSeasons.length} saison(s)</p>
                  <div className="csf-card-foot">
                    <Link href={`/csfmmph/admin/championships/${championship.id}`} className="csf-btn csf-btn--ghost csf-btn--sm">
                      Gérer
                    </Link>
                    <Link href={`/csfmmph/championships/${championship.slug}`} className="csf-small csf-gold">Vue publique ›</Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="csf-grid csf-grid--2">
        <section className="csf-section">
          <SectionHead kicker="Résultats" title="En attente de validation" />
          {!pending || pending.length === 0 ? (
            <Empty>Aucun résultat en attente.</Empty>
          ) : (
            <div className="csf-section">
              {pending.map((match) => (
                <div key={match.id} className="csf-card">
                  <div className="csf-spread">
                    <span className="csf-small csf-muted">
                      {(match.csf_seasons as { label?: string } | null)?.label ?? 'Saison'} · {match.round_label ?? 'Match'}
                    </span>
                    <StatusBadge status={match.status} />
                  </div>
                  <Link href={`/csfmmph/matches/${match.id}`} className="csf-gold">Ouvrir le match ›</Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="csf-section">
          <SectionHead kicker="Sécurité" title="Journal d’audit récent" />
          {!audit || audit.length === 0 ? (
            <Empty>Aucun événement enregistré.</Empty>
          ) : (
            <ul className="csf-timeline">
              {audit.map((entry) => (
                <li key={entry.id}>
                  <div className="csf-timeline-date">{formatDate(entry.created_at)}</div>
                  <div className="csf-timeline-title">{entry.action} · {entry.object_type}</div>
                  {entry.reason ? <div className="csf-small csf-muted">{entry.reason}</div> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {session.isPrincipal ? (
        <section className="csf-section">
          <SectionHead kicker="Nominations" title="Administrateurs actifs" />
          {!assignments || assignments.length === 0 ? (
            <Empty>Aucune nomination active.</Empty>
          ) : (
            <div className="csf-table-wrap">
              <table className="csf-table">
                <thead>
                  <tr>
                    <th scope="col">Membre</th>
                    <th scope="col">Rôle</th>
                    <th scope="col">Périmètre</th>
                    <th scope="col">Nommé le</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((assignment) => {
                    const member = assignment.csf_members as { nickname?: string; community_code?: string } | null;
                    const championship = championshipList.find((c) => c.id === assignment.championship_id);
                    return (
                      <tr key={assignment.id}>
                        <td className="csf-cell-team">
                          <span className="csf-team-name">{member?.nickname ?? assignment.member_id}</span>
                        </td>
                        <td data-label="Rôle">{assignment.role}</td>
                        <td data-label="Périmètre">{championship?.name ?? 'Global'}</td>
                        <td data-label="Nommé le">{formatDate(assignment.granted_at)}</td>
                        <td data-label="Action">
                          <form action={revokeRoleAction} className="csf-row">
                            <input type="hidden" name="assignmentId" value={assignment.id} />
                            <input type="hidden" name="reason" value="Révocation administrative" />
                            <button className="csf-btn csf-btn--danger csf-btn--sm" type="submit">Révoquer</button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {session.isPrincipal && assignmentHistory && assignmentHistory.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Traçabilité" title="Historique des révocations" />
          <ul className="csf-timeline">
            {assignmentHistory.map((assignment) => {
              const member = assignment.csf_members as { nickname?: string } | null;
              return (
                <li key={assignment.id}>
                  <div className="csf-timeline-date">{formatDate(assignment.revoked_at)}</div>
                  <div className="csf-timeline-title">{member?.nickname ?? assignment.member_id} · {assignment.role}</div>
                  {assignment.note ? <div className="csf-small csf-muted">{assignment.note}</div> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {announcements && announcements.length > 0 ? (
        <section className="csf-section">
          <SectionHead kicker="Publications" title="Dernières publications" />
          <div className="csf-grid">
            {announcements.map((item) => (
              <div key={item.id} className="csf-card">
                <div className="csf-card-head">
                  <span className="csf-card-title">{item.title}</span>
                  <StatusBadge status={item.status} />
                </div>
                <span className="csf-small csf-muted">{formatDate(item.created_at)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

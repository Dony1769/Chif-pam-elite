'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Coins,
  ExternalLink,
  History,
  Info,
  Loader2,
  Lock,
  Megaphone,
  ShieldCheck,
  Target,
  ToggleLeft,
  ToggleRight,
  X,
} from 'lucide-react';
import { claimMissionAction, markSponsoredReturnAction, saveAdConsentAction, startSponsoredVisitAction } from '@/app/actions/adActions';
import { Pill, Progress, Reveal, SectionHeading } from '@/components/chifpam/ui';

export type AdCampaign = {
  campaign_key: string;
  name: string;
  kind: string;
  reward_cp: number;
  daily_limit: number;
  cooldown_seconds: number;
  active: boolean;
  placement: string;
  notes: string | null;
};

export type AdConsent = {
  popunder: boolean;
  personalized: boolean;
  updated_at: string | null;
};

export type AdMission = {
  id: string;
  title: string;
  sponsor: string;
  body: string;
  question: string;
  options: string[];
  reward_cp: number;
  daily_limit: number;
  ends_at: string | null;
};

export type AdHistoryRow = {
  id: string;
  campaign: string;
  kind: string;
  status: string;
  started_at: string;
  returned_at: string | null;
  verified_at: string | null;
  duration_seconds: number | null;
  reward_cp: number;
};

export type AdBudget = {
  funded_cp: number;
  spent_cp: number;
  remaining_cp: number;
  updated_at: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  started: 'Ouverte',
  returned: 'Retour enregistré',
  verified: 'Vérifiée',
  rejected: 'Non validée',
  expired: 'Expirée',
};

function MonetagPopunder({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined') return;
    if (sessionStorage.getItem('cpn.popunder.loaded') === '1') return;
    const script = document.createElement('script');
    script.dataset.zone = '12502645';
    script.src = 'https://al5sm.com/tag.min.js';
    script.async = true;
    script.id = 'cpn-monetag-popunder';
    document.body.appendChild(script);
    sessionStorage.setItem('cpn.popunder.loaded', '1');
    return () => {
      document.getElementById('cpn-monetag-popunder')?.remove();
    };
  }, [enabled]);
  return null;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="cpn-toggle"
    />
  );
}

export function SponsorCenter({
  campaigns,
  consent: initialConsent,
  missions,
  history,
  budget,
}: {
  campaigns: AdCampaign[];
  consent: AdConsent;
  missions: AdMission[];
  history: AdHistoryRow[];
  budget: AdBudget;
}) {
  const router = useRouter();
  const [consent, setConsent] = useState(initialConsent);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [missionResults, setMissionResults] = useState<Record<string, { correct: boolean; reward: number; message: string }>>({});

  const direct = useMemo(() => campaigns.find((campaign) => campaign.campaign_key === 'monetag-direct'), [campaigns]);
  const rewarded = useMemo(() => campaigns.find((campaign) => campaign.campaign_key === 'monetag-rewarded'), [campaigns]);
  const budgetPct = budget.funded_cp > 0 ? (budget.spent_cp / budget.funded_cp) * 100 : 0;
  const rewardsOpen = budget.remaining_cp > 0;

  const toggleConsent = async (key: 'popunder' | 'personalized', value: boolean) => {
    const next = { ...consent, [key]: value };
    setConsent(next);
    setLoading(true);
    const result = await saveAdConsentAction(next.popunder, next.personalized);
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      setConsent(consent);
    }
  };

  const openDirect = async () => {
    setLoading(true);
    setError(null);
    setMessage(null);
    const result = await startSponsoredVisitAction('monetag-direct');
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSessionId(result.data.session_id);
    const win = window.open(result.data.url ?? '', '_blank');
    if (!win) {
      setError('La fenêtre a été bloquée. Autorisez les pop-ups pour ouvrir l’offre.');
      return;
    }
    // `noopener` dans window.open renvoie toujours null : on coupe le lien manuellement.
    try { win.opener = null; } catch {}
    setError(null);
    setMessage('Offre ouverte. Revenez sur cette page après votre visite pour enregistrer le retour.');
  };

  const markReturn = async () => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    const result = await markSponsoredReturnAction(sessionId);
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setMessage(`Retour enregistré (${result.data.duration_seconds}s). Aucune récompense CP n’est attachée à ce format.`);
    setSessionId(null);
    router.refresh();
  };

  const answerMission = async (mission: AdMission, choice: number) => {
    if (!rewardsOpen) {
      setError('Budget de récompenses épuisé. Les missions seront recréditées après le prochain financement.');
      return;
    }
    setAnswers((current) => ({ ...current, [mission.id]: choice }));
    setLoading(true);
    const result = await claimMissionAction(mission.id, choice);
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setMissionResults((current) => ({
      ...current,
      [mission.id]: { correct: result.data.correct, reward: result.data.reward_cp, message: result.data.message },
    }));
    router.refresh();
  };

  return (
    <div className="space-y-7">
      <MonetagPopunder enabled={consent.popunder} />

      <section className="cpn-sponsor">
        <div className="cpn-sponsor__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Megaphone size={12} /> Centre sponsors</p>
            <h1 className="cpn-h1 mt-3">Le sponsoring,<br />sans piège.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              ChifPam distingue trois choses : les offres sponsorisées volontaires, les missions vérifiées
              et les récompenses CP. Une visite ne devient jamais une récompense sans validation du partenaire.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Pill tone="gold"><Coins size={11} /> Missions : 1 à 3 CP</Pill>
              <Pill tone="accent"><ShieldCheck size={11} /> Validation serveur</Pill>
              <Pill><Lock size={11} /> Aucun clic récompensé</Pill>
            </div>
          </div>
          <div className="cpn-card p-5">
            <div className="flex items-center justify-between">
              <p className="cpn-kicker">Budget utilisateurs</p>
              <span className="text-[10px] font-bold text-white/35">{Math.round(budgetPct)}% utilisé</span>
            </div>
            <p className="mt-2 text-3xl font-black tabular-nums text-[var(--cpn-gold)]">
              {budget.remaining_cp.toLocaleString('fr-FR')} <span className="text-sm">CP</span>
            </p>
            <p className="cpn-small mt-1">Disponible pour les récompenses. Alimenté par les revenus nets réels.</p>
            <div className="mt-4"><Progress value={budget.spent_cp} max={Math.max(budget.funded_cp, 1)} /></div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
              <div className="rounded-xl border border-white/8 bg-white/3 px-3 py-2">
                <span className="block text-white/35">Financé</span>
                <span className="font-bold tabular-nums text-white/75">{budget.funded_cp.toLocaleString('fr-FR')} CP</span>
              </div>
              <div className="rounded-xl border border-white/8 bg-white/3 px-3 py-2">
                <span className="block text-white/35">Distribué</span>
                <span className="font-bold tabular-nums text-white/75">{budget.spent_cp.toLocaleString('fr-FR')} CP</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {error ? (
        <div className="flex items-start gap-3 rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">
          <CircleAlert size={15} className="mt-0.5 shrink-0" /> <span>{error}</span>
        </div>
      ) : null}
      {message ? (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-200">
          <Check size={15} className="mt-0.5 shrink-0" /> <span>{message}</span>
        </div>
      ) : null}

      <div className="cpn-split">
        <div className="space-y-4">
          <Reveal>
            <SectionHeading kicker="Offre volontaire" title="Visite sponsorisée" />
            <div className="cpn-card" data-accent="amber">
              <div className="cpn-card__pad">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">{direct?.name ?? 'Visite sponsorisée'}</p>
                    <p className="cpn-small mt-1 max-w-lg">
                      Vous choisissez d’ouvrir une offre partenaire. ChifPam enregistre une session, l’heure de
                      départ et le retour. Aucun CP n’est crédité pour ce format : Monetag ne propose pas de
                      récompense vérifiable sur le web.
                    </p>
                  </div>
                  <Pill tone="gold"><ExternalLink size={11} /> Direct Link</Pill>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => void openDirect()} disabled={loading || !direct} className="cpn-btn cpn-btn--gold">
                    {loading ? <Loader2 size={14} className="animate-spin" /> : <ArrowUpRight size={14} />} Ouvrir l’offre
                  </button>
                  {sessionId ? (
                    <button type="button" onClick={() => void markReturn()} disabled={loading} className="cpn-btn">
                      <Check size={14} /> J’ai terminé la visite
                    </button>
                  ) : null}
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  {[
                    ['Session', 'Créée côté serveur'],
                    ['Retour', 'Horodaté, jamais récompensé'],
                    ['Durée', 'Enregistrée pour audit'],
                  ].map(([title, text]) => (
                    <div key={title} className="rounded-xl border border-white/8 bg-white/3 px-3 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-white/30">{title}</p>
                      <p className="mt-1 text-[11px] text-white/65">{text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal>
            <SectionHeading kicker="Récompense vérifiée" title="Zone récompensée" />
            <div className="cpn-card">
              <div className="cpn-card__pad">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/5 text-white/55"><Target size={18} /></span>
                  <div>
                    <p className="text-sm font-bold">{rewarded?.active ? 'Zone récompensée active' : 'Zone récompensée à configurer'}</p>
                    <p className="cpn-small mt-1">
                      {rewarded?.active
                        ? 'Les récompenses ne sont créditées qu’après un postback signé du partenaire.'
                        : 'Le format récompensé Monetag doit être activé dans le tableau de bord, puis son postback signé configuré. Tant que ce n’est pas fait, ChifPam n’affiche aucune promesse de CP.'}
                    </p>
                  </div>
                </div>
                <div className="mt-4 rounded-xl border border-white/8 bg-white/3 px-4 py-3 text-[11px] leading-5 text-white/45">
                  <Info size={13} className="mr-1 inline" />
                  Le postback est reçu sur <code className="rounded bg-black/30 px-1 py-0.5 text-white/65">/api/ads/postback</code> avec un secret serveur.
                  Un minuteur JavaScript n’est jamais accepté comme preuve.
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal>
            <SectionHeading kicker="Missions ChifPam" title="Répondre, pas cliquer" />
            <div className="space-y-3">
              {missions.length === 0 ? (
                <div className="cpn-card cpn-card__pad text-center">
                  <p className="text-sm font-bold text-white/70">Aucune mission active</p>
                  <p className="cpn-small mt-1">Les missions reviennent avec les campagnes sponsorisées.</p>
                </div>
              ) : (
                missions.map((mission) => {
                  const result = missionResults[mission.id];
                  const picked = answers[mission.id];
                  return (
                    <div key={mission.id} className="cpn-card" data-accent="emerald">
                      <div className="cpn-card__pad">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Pill tone="accent">{mission.sponsor}</Pill>
                          <Pill tone="gold">{rewardsOpen ? `+${mission.reward_cp} CP` : 'Suspendu'}</Pill>
                        </div>
                        <p className="mt-3 text-sm font-bold">{mission.title}</p>
                        <p className="cpn-small mt-1">{mission.body}</p>
                        <p className="mt-4 text-[12px] font-semibold text-white/80">{mission.question}</p>
                        {!rewardsOpen ? (
                          <p className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-[10px] font-semibold text-amber-200">
                            Budget épuisé : la mission est en lecture seule jusqu’au prochain financement.
                          </p>
                        ) : null}
                        <div className="mt-3 grid gap-2">
                          {mission.options.map((option, index) => {
                            const isPicked = picked === index;
                            const isCorrect = result?.correct && isPicked;
                            const isWrong = result && !result.correct && isPicked;
                            return (
                              <button
                                key={`${mission.id}-${index}`}
                                type="button"
                                disabled={Boolean(result) || loading || !rewardsOpen}
                                onClick={() => void answerMission(mission, index)}
                                className={`cpn-answer ${isPicked ? 'is-picked' : ''} ${isCorrect ? 'is-correct' : ''} ${isWrong ? 'is-wrong' : ''}`}
                              >
                                <span className="cpn-answer__key">{String.fromCharCode(65 + index)}</span>
                                <span>{option}</span>
                                {isCorrect ? <Check size={14} className="ml-auto text-emerald-300" /> : null}
                                {isWrong ? <X size={14} className="ml-auto text-rose-300" /> : null}
                              </button>
                            );
                          })}
                        </div>
                        {result ? (
                          <p className={`mt-3 text-[11px] font-semibold ${result.correct ? 'text-emerald-200' : 'text-rose-200'}`}>
                            {result.message} {result.reward > 0 ? `(+${result.reward} CP)` : ''}
                          </p>
                        ) : (
                          <p className="mt-3 text-[10px] text-white/30">Une seule tentative par mission et par jour.</p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Reveal>
        </div>

        <div className="space-y-4">
          <Reveal>
            <div className="cpn-card">
              <div className="cpn-card__pad">
                <p className="cpn-kicker cpn-kicker--accent"><ToggleRight size={12} /> Consentement</p>
                <p className="cpn-small mt-2">Vous contrôlez les formats chargés. Le popunder reste désactivé par défaut.</p>
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/3 px-3 py-3">
                    <div>
                      <p className="text-xs font-bold">Popunder Monetag</p>
                      <p className="mt-0.5 text-[10px] text-white/35">Chargé une fois par session, après accord.</p>
                    </div>
                    <Toggle checked={consent.popunder} onChange={(value) => void toggleConsent('popunder', value)} label="Activer le popunder" />
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-white/3 px-3 py-3">
                    <div>
                      <p className="text-xs font-bold">Personnalisation</p>
                      <p className="mt-0.5 text-[10px] text-white/35">Autoriser des offres adaptées.</p>
                    </div>
                    <Toggle checked={consent.personalized} onChange={(value) => void toggleConsent('personalized', value)} label="Activer la personnalisation" />
                  </div>
                </div>
                <p className="mt-3 text-[10px] leading-4 text-white/30">
                  Le popunder peut être bloqué par le navigateur. ChifPam ne le déclenche jamais au chargement,
                  au survol ou au défilement.
                </p>
              </div>
            </div>
          </Reveal>

          <Reveal>
            <div className="cpn-card">
              <div className="cpn-card__pad">
                <p className="cpn-kicker cpn-kicker--accent"><History size={12} /> Historique</p>
                <div className="mt-3 space-y-2">
                  {history.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-white/40">Aucune session publicitaire.</p>
                  ) : (
                    history.slice(0, 6).map((row) => (
                      <div key={row.id} className="rounded-xl border border-white/8 bg-white/3 px-3 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-[11px] font-semibold text-white/70">{row.campaign}</p>
                          <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-white/35">{STATUS_LABEL[row.status] ?? row.status}</span>
                        </div>
                        <p className="mt-1 text-[9px] text-white/30">
                          {new Date(row.started_at).toLocaleString('fr-FR')}
                          {row.duration_seconds ? ` · ${row.duration_seconds}s` : ''}
                          {row.reward_cp > 0 ? ` · +${row.reward_cp} CP` : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal>
            <div className="cpn-card">
              <div className="cpn-card__pad">
                <p className="cpn-kicker"><ShieldCheck size={12} /> Règles ChifPam</p>
                <ul className="mt-3 space-y-2 text-[11px] leading-5 text-white/45">
                  <li className="flex gap-2"><Check size={13} className="mt-0.5 shrink-0 text-emerald-300" /> Aucune récompense pour un simple clic.</li>
                  <li className="flex gap-2"><Check size={13} className="mt-0.5 shrink-0 text-emerald-300" /> Une session par appareil et par campagne.</li>
                  <li className="flex gap-2"><Check size={13} className="mt-0.5 shrink-0 text-emerald-300" /> Plafond de 3 CP par action récompensée.</li>
                  <li className="flex gap-2"><Check size={13} className="mt-0.5 shrink-0 text-emerald-300" /> Budget utilisateurs jamais dépassé.</li>
                </ul>
              </div>
            </div>
          </Reveal>
        </div>
      </div>

      <div className="flex items-center gap-2 text-[10px] text-white/25">
        <ToggleLeft size={12} /> Les formats publicitaires dépendent du consentement et des règles du fournisseur.
      </div>
    </div>
  );
}

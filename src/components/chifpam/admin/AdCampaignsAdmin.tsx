'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, ExternalLink, Loader2, Megaphone, Power, ShieldCheck } from 'lucide-react';
import { setAdCampaignAction } from '@/app/admin-chif-pam/ads/actions';

export type AdCampaign = {
  campaign_key: string;
  kind: string;
  name: string;
  url: string | null;
  reward_cp: number;
  active: boolean;
  cooldown_seconds: number;
  daily_limit: number;
};

export function AdCampaignsAdmin({ campaigns }: { campaigns: AdCampaign[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [rewards, setRewards] = useState<Record<string, number>>(
    Object.fromEntries(campaigns.map((campaign) => [campaign.campaign_key, campaign.reward_cp]))
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = (campaign: AdCampaign, active: boolean) => {
    setBusy(campaign.campaign_key);
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await setAdCampaignAction(campaign.campaign_key, active, rewards[campaign.campaign_key] ?? 0);
      setBusy(null);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setMessage(result.message);
      router.refresh();
    });
  };

  return (
    <div className="cpn space-y-6">
      <section className="cpn-hero" data-accent="gold">
        <div className="cpn-hero__art" aria-hidden="true" />
        <div className="cpn-hero__grid">
          <div>
            <p className="cpn-kicker cpn-kicker--accent"><Megaphone size={12} /> Publicités</p>
            <h1 className="cpn-h1 mt-3">Campagnes<br />Monetag.</h1>
            <p className="cpn-lead mt-4 max-w-xl">
              Le Direct Link ne crédite jamais de CP. Seul le format récompensé, confirmé par un
              postback signé, peut créditer 3 CP maximum par action.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="cpn-pill"><ShieldCheck size={11} /> Postback signé</span>
              <span className="cpn-pill"><CheckCircle2 size={11} /> 3 CP maximum</span>
            </div>
          </div>
          <div className="cpn-card p-5">
            <p className="cpn-kicker">Règle de sécurité</p>
            <p className="mt-2 text-sm text-white/65">
              Ne pas activer la campagne récompensée sans budget <code>user_rewards</code> et sans
              URL de postback configurée chez Monetag. Un clic ou une impression ne suffit jamais.
            </p>
          </div>
        </div>
      </section>

      {error ? <p className="rounded-xl border border-rose-400/20 bg-rose-400/8 px-4 py-3 text-xs text-rose-200">{error}</p> : null}
      {message ? <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/8 px-4 py-3 text-xs text-emerald-200">{message}</p> : null}

      <div className="grid gap-3 lg:grid-cols-2">
        {campaigns.map((campaign) => {
          const isDirect = campaign.kind === 'direct_link';
          return (
            <article key={campaign.campaign_key} className="cpn-card p-5" data-accent={isDirect ? 'cyan' : 'gold'}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="cpn-kicker">{campaign.kind.replaceAll('_', ' ')}</p>
                  <h2 className="mt-2 text-lg font-black">{campaign.name}</h2>
                  <p className="cpn-small mt-1">{campaign.campaign_key}</p>
                </div>
                <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${campaign.active ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200' : 'border-white/10 bg-white/5 text-white/45'}`}>
                  {campaign.active ? 'Active' : 'Inactive'}
                </span>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2">
                  <dt className="cpn-small">Récompense</dt>
                  <dd className="mt-1 font-black text-white/85">{isDirect ? 'Aucune' : `${campaign.reward_cp} CP`}</dd>
                </div>
                <div className="rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2">
                  <dt className="cpn-small">Limite / cooldown</dt>
                  <dd className="mt-1 font-black text-white/85">{campaign.daily_limit} / {campaign.cooldown_seconds}s</dd>
                </div>
              </dl>

              {campaign.url ? (
                <a href={campaign.url} target="_blank" rel="noreferrer" className="cpn-small mt-3 inline-flex items-center gap-1 text-[var(--cpn-accent)] hover:underline">
                  Ouvrir le lien <ExternalLink size={11} />
                </a>
              ) : null}

              {!isDirect ? (
                <label className="mt-4 block text-[10px] font-bold uppercase tracking-widest text-white/45">
                  Récompense (0 à 3 CP)
                  <input
                    type="number"
                    min={0}
                    max={3}
                    value={rewards[campaign.campaign_key] ?? 0}
                    onChange={(event) => setRewards((current) => ({ ...current, [campaign.campaign_key]: Number(event.target.value) }))}
                    className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none"
                  />
                </label>
              ) : null}

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => save(campaign, !campaign.active)}
                  disabled={pending || busy === campaign.campaign_key}
                  className={`cpn-btn ${campaign.active ? 'cpn-btn--ghost' : 'cpn-btn--primary'}`}
                >
                  {busy === campaign.campaign_key ? <Loader2 size={14} className="animate-spin" /> : <Power size={14} />}
                  {campaign.active ? 'Désactiver' : 'Activer'}
                </button>
                {!isDirect ? (
                  <button
                    type="button"
                    onClick={() => save(campaign, campaign.active)}
                    disabled={pending || busy === campaign.campaign_key}
                    className="cpn-btn cpn-btn--ghost"
                  >
                    Enregistrer les CP
                  </button>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

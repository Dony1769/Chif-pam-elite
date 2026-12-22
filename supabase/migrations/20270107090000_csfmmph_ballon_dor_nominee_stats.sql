-- CSFMMPH — Ballon d'Or : la saison d'un nommé, en une requête.
--
-- Le votant ouvre un nommé dans la liste et lit ses performances sans quitter
-- le bulletin. Recalculer ces chiffres côté application demanderait de
-- recharger les sept championnats ; la base les agrège donc directement depuis
-- les résultats validés (`csf_match_outcomes`) et les relevés facultatifs
-- (`csf_match_stats`).
--
-- Les saisons sont fournies par l'appelant : ce sont exactement celles qui ont
-- servi à la nomination (saison courante de chaque championnat pesé, barrage
-- exclu). Aucune règle de périmètre n'est dupliquée ici.

create or replace function public.csf_ballon_dor_candidate_stats(
  p_season_ids uuid[],
  p_member_ids uuid[]
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with scope as (
    select unnest(p_season_ids) as season_id
  ),
  members as (
    select unnest(p_member_ids) as member_id
  ),
  lines as (
    select
      part.member_id,
      o.season_id,
      case when o.goals_for > o.goals_against then 1 else 0 end as win,
      case when o.goals_for = o.goals_against then 1 else 0 end as draw,
      case when o.goals_for < o.goals_against then 1 else 0 end as loss,
      case when o.goals_against = 0 then 1 else 0 end as clean_sheet,
      o.goals_for,
      o.goals_against,
      ms.match_id is not null as has_stats,
      case when m.home_participation_id = o.participation_id
           then ms.home_shots_on_target else ms.away_shots_on_target end as shots_on_target,
      case when m.home_participation_id = o.participation_id
           then ms.home_possession else ms.away_possession end as possession,
      case when m.home_participation_id = o.participation_id
           then ms.home_pass_accuracy else ms.away_pass_accuracy end as pass_accuracy
    from public.csf_match_outcomes o
    join scope sc on sc.season_id = o.season_id
    join public.csf_participations part on part.id = o.participation_id
    join members mem on mem.member_id = part.member_id
    join public.csf_matches m on m.id = o.match_id
    left join public.csf_match_stats ms on ms.match_id = o.match_id
  ),
  totals as (
    select
      member_id,
      count(*)::int as matches,
      coalesce(sum(win), 0)::int as wins,
      coalesce(sum(draw), 0)::int as draws,
      coalesce(sum(loss), 0)::int as losses,
      coalesce(sum(goals_for), 0)::int as goals_for,
      coalesce(sum(goals_against), 0)::int as goals_against,
      coalesce(sum(clean_sheet), 0)::int as clean_sheets,
      count(distinct season_id)::int as competitions,
      round(avg(shots_on_target) filter (where has_stats and shots_on_target is not null), 1) as shots_on_target,
      round(avg(possession) filter (where has_stats and possession is not null))::int as possession,
      round(avg(pass_accuracy) filter (where has_stats and pass_accuracy is not null))::int as pass_accuracy
    from lines
    group by member_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'memberId', t.member_id,
           'matches', t.matches,
           'wins', t.wins,
           'draws', t.draws,
           'losses', t.losses,
           'goalsFor', t.goals_for,
           'goalsAgainst', t.goals_against,
           'cleanSheets', t.clean_sheets,
           'competitions', t.competitions,
           'shotsOnTarget', t.shots_on_target,
           'possession', t.possession,
           'passAccuracy', t.pass_accuracy
         )), '[]'::jsonb)
    from totals t;
$$;

comment on function public.csf_ballon_dor_candidate_stats(uuid[], uuid[]) is
  'Saison agrégée des nommés du Ballon d''Or : bilan, buts, clean sheets et moyennes de relevés.';

grant execute on function public.csf_ballon_dor_candidate_stats(uuid[], uuid[]) to anon, authenticated;

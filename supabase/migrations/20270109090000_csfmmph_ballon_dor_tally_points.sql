-- CSFMMPH — Ballon d'Or : barème du dépouillement aligné sur le bulletin top 3.
--
-- `csf_cast_ballon_dor_ballot` n'accepte que trois noms depuis le scrutin à deux
-- tours, et `csf_ballon_dor_ranking` note 5, 3 puis 1 point. Le dépouillement,
-- lui, gardait l'ancien barème à dix rangs (11 - rang, soit 10/9/8) : le public
-- lisait des totaux qui ne correspondaient ni à l'affichage « 5, 3 puis 1 point »
-- ni au classement composite, et deux bulletins identiques ne pesaient pas la
-- même chose d'un écran à l'autre.

create or replace function public.csf_ballon_dor_tally(p_edition_id uuid)
returns table (
  member_id uuid,
  nickname text,
  community_code text,
  points numeric,
  firsts int,
  ballots int,
  player_points numeric,
  admin_points numeric,
  principal_points numeric
) language plpgsql stable security definer set search_path = '' as $$
declare
  v_status text;
begin
  select e.status into v_status from public.csf_ballon_dor_editions e where e.id = p_edition_id;
  if v_status is null then
    raise exception 'CSFMMPH: édition introuvable.' using errcode = 'no_data_found';
  end if;
  if v_status not in ('closed', 'published') and not public.csf_is_principal() then
    raise exception 'CSFMMPH: dépouillement réservé aux ADM principaux avant la clôture.'
      using errcode = 'insufficient_privilege';
  end if;

  return query
  with scored as (
    select v.candidate_member_id as candidate,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight) as pts,
           count(*) filter (where v.rank = 1) as firsts,
           count(distinct v.voter_member_id) as ballots,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight)
             filter (where v.weight < 1.2) as player_pts,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight)
             filter (where v.weight >= 1.2 and v.weight < 1.55) as admin_pts,
           sum((case v.rank when 1 then 5 when 2 then 3 else 1 end) * v.weight)
             filter (where v.weight >= 1.55) as principal_pts
    from public.csf_ballon_dor_votes v
    where v.edition_id = p_edition_id
    group by v.candidate_member_id
  )
  select s.candidate, m.nickname, m.community_code,
         round(s.pts, 2), s.firsts::int, s.ballots::int,
         round(coalesce(s.player_pts, 0), 2),
         round(coalesce(s.admin_pts, 0), 2),
         round(coalesce(s.principal_pts, 0), 2)
  from scored s
  join public.csf_members m on m.id = s.candidate
  order by s.pts desc, s.firsts desc, s.ballots desc, m.nickname;
end;
$$;

grant execute on function public.csf_ballon_dor_tally(uuid) to anon, authenticated;

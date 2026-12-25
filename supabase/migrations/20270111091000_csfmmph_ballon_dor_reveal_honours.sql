-- CSFMMPH — la révélation du Ballon d'Or expose aussi le palmarès (10 % du score).
--
-- `csf_ballon_dor_spotlight` renvoyait la note, la performance et le score, mais
-- pas le palmarès : l'écran de révélation affichait donc 0. La fonction est
-- redéfinie à l'identique, avec `honours` dans le top 5.

create or replace function public.csf_ballon_dor_spotlight(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_edition public.csf_ballon_dor_editions;
  v_nominees jsonb;
  v_own jsonb;
  v_rank jsonb;
  v_weight numeric;
begin
  if p_member is null then
    return jsonb_build_object('kind', 'none');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'memberId', cand.member_id,
           'nickname', m.nickname,
           'code', m.community_code,
           'club', coalesce(p.club, 'Sans club'),
           'rating', round(cand.seed_rating, 2),
           'matches', cand.seed_matches,
           'rank', cand.seed_rank
         ) order by cand.seed_rank), '[]'::jsonb)
    into v_nominees
    from public.csf_ballon_dor_candidates cand
    join public.csf_members m on m.id = cand.member_id
    left join lateral (
      select max(part.club_name_snapshot) as club
        from public.csf_participations part
       where part.member_id = cand.member_id
    ) p on true;

  -- 1. Tour des players.
  select * into v_edition
    from public.csf_ballon_dor_editions
   where status = 'voting'
   order by edition_no desc
   limit 1;

  if v_edition.id is not null
     and (v_edition.closes_at is null or now() <= v_edition.closes_at)
     and public.csf_ballon_dor_eligible(p_member, v_edition.id)
     and not exists (
       select 1 from public.csf_ballon_dor_votes v
        where v.edition_id = v_edition.id and v.phase = 'player' and v.voter_member_id = p_member
     )
     and not exists (
       select 1 from public.csf_ballon_dor_abstentions a
        where a.edition_id = v_edition.id and a.phase = 'player' and a.member_id = p_member
     )
  then
    return jsonb_build_object(
      'kind', 'vote',
      'phase', 'player',
      'editionId', v_edition.id,
      'label', v_edition.label,
      'closesAt', v_edition.closes_at,
      'nominees', v_nominees,
      'selfId', p_member
    );
  end if;

  -- 2. Tour des ADM.
  v_weight := public.csf_ballot_weight(p_member);

  select * into v_edition
    from public.csf_ballon_dor_editions
   where status = 'admin_voting'
   order by edition_no desc
   limit 1;

  if v_edition.id is not null
     and v_weight > 1.00
     and (v_edition.admin_closes_at is null or now() <= v_edition.admin_closes_at)
     and not exists (
       select 1 from public.csf_ballon_dor_votes v
        where v.edition_id = v_edition.id and v.phase = 'admin' and v.voter_member_id = p_member
     )
     and not exists (
       select 1 from public.csf_ballon_dor_abstentions a
        where a.edition_id = v_edition.id and a.phase = 'admin' and a.member_id = p_member
     )
  then
    return jsonb_build_object(
      'kind', 'admin_vote',
      'phase', 'admin',
      'editionId', v_edition.id,
      'label', v_edition.label,
      'closesAt', v_edition.admin_closes_at,
      'nominees', v_nominees,
      'selfId', p_member
    );
  end if;

  -- 3. Révélation : une seule fois par membre, sur les éditions récentes.
  select * into v_edition
    from public.csf_ballon_dor_editions e
   where e.status = 'published'
     and e.published_at > now() - interval '30 days'
     and not exists (
       select 1 from public.csf_ballon_dor_reveals r
        where r.edition_id = e.id and r.member_id = p_member
     )
   order by e.edition_no desc
   limit 1;

  if v_edition.id is not null then
    select jsonb_agg(jsonb_build_object(
             'position', r.place,
             'memberId', r.member_id,
             'nickname', r.nickname,
             'code', r.community_code,
             'club', r.club,
             'rating', r.rating,
             'matches', r.matches,
             'performance', r.performance,
             'honours', r.honours,
             'votePoints', r.vote_points,
             'score', r.score
           ) order by r.place)
      into v_rank
      from public.csf_ballon_dor_ranking(v_edition.id) r
     where r.place <= 5;

    return jsonb_build_object(
      'kind', 'reveal',
      'editionId', v_edition.id,
      'label', v_edition.label,
      'publishedAt', v_edition.published_at,
      'top', coalesce(v_rank, '[]'::jsonb),
      'winner', v_rank -> 0
    );
  end if;

  return jsonb_build_object('kind', 'none');
end;
$$;

-- Le serveur seul décide ce qu'un membre voit : il passe l'identifiant du membre
-- et appelle la fonction avec la clé de service. Aucun navigateur ne peut donc
-- interroger l'état d'un autre membre.
revoke execute on function public.csf_ballon_dor_spotlight(uuid) from public, anon, authenticated;

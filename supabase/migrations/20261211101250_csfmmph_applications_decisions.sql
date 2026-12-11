-- CSFMMPH — décisions sur les candidatures.

begin;

create or replace function public.csf_decide_application(
  p_application_id uuid, p_decision text, p_reason text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_app public.csf_season_applications;
begin
  if p_decision not in ('accepted', 'rejected', 'waitlisted', 'withdrawn') then
    raise exception 'CSFMMPH: décision invalide.' using errcode = 'check_violation';
  end if;
  select * into v_app from public.csf_season_applications where id = p_application_id for update;
  if v_app.id is null then
    raise exception 'CSFMMPH: candidature introuvable.' using errcode = 'no_data_found';
  end if;
  perform public.csf_assert_season_manager(v_app.season_id);
  if v_app.status not in ('pending', 'waitlisted') then
    raise exception 'CSFMMPH: candidature déjà traitée.' using errcode = 'check_violation';
  end if;

  if p_decision = 'accepted' then
    perform public.csf_accept_application_internal(p_application_id);
  elsif p_decision = 'waitlisted' then
    update public.csf_season_applications
       set status = 'waitlisted', decision_reason = nullif(btrim(coalesce(p_reason, '')), ''),
           decided_by = (select auth.uid()), decided_at = now(),
           waitlist_position = coalesce((
             select max(waitlist_position) + 1 from public.csf_season_applications
             where season_id = v_app.season_id and status = 'waitlisted'
           ), 1)
     where id = p_application_id;
  else
    update public.csf_season_applications
       set status = p_decision, decision_reason = nullif(btrim(coalesce(p_reason, '')), ''),
           decided_by = (select auth.uid()), decided_at = now()
     where id = p_application_id;
  end if;

  perform public.csf_notify(v_app.member_id, 'application', 'Candidature ' || p_decision,
    nullif(btrim(coalesce(p_reason, '')), ''), '/csfmmph/seasons/' || v_app.season_id::text);
  perform public.csf_log_audit('application.decide', 'csf_season_applications', p_application_id::text,
    jsonb_build_object('status', v_app.status), jsonb_build_object('status', p_decision), p_reason);
end;
$$;
grant execute on function public.csf_decide_application(uuid, text, text) to authenticated;

create or replace function public.csf_withdraw_application(p_application_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.csf_require_member();
  v_app public.csf_season_applications;
begin
  select * into v_app from public.csf_season_applications where id = p_application_id for update;
  if v_app.id is null or v_app.member_id <> v_uid then
    raise exception 'CSFMMPH: candidature introuvable.' using errcode = 'no_data_found';
  end if;
  if v_app.status not in ('pending', 'waitlisted') then
    raise exception 'CSFMMPH: candidature non retirable.' using errcode = 'check_violation';
  end if;
  update public.csf_season_applications
     set status = 'withdrawn', decision_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         decided_at = now()
   where id = p_application_id;
  perform public.csf_log_audit('application.withdraw', 'csf_season_applications', p_application_id::text,
    jsonb_build_object('status', v_app.status), jsonb_build_object('status', 'withdrawn'), p_reason);
end;
$$;
grant execute on function public.csf_withdraw_application(uuid, text) to authenticated;

create or replace function public.csf_promote_waitlist(p_season_id uuid, p_count int default 1)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_app record;
  v_done int := 0;
begin
  perform public.csf_assert_season_manager(p_season_id);
  for v_app in
    select id from public.csf_season_applications
    where season_id = p_season_id and status = 'waitlisted'
    order by priority desc, waitlist_position nulls last, created_at
    limit greatest(coalesce(p_count, 1), 0)
  loop
    perform public.csf_accept_application_internal(v_app.id);
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;
grant execute on function public.csf_promote_waitlist(uuid, int) to authenticated;

commit;

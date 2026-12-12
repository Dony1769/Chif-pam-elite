-- CSFMMPH — erreurs de nomination lisibles.
--
-- Un championnat accepte autant d'ADM de championnat que nécessaire : l'index
-- `csf_admin_one_active_championship` porte sur (member_id, championship_id).
-- Seule la répétition exacte (même membre, même rôle, même périmètre) est
-- refusée. Ce doublon renvoyait l'erreur Postgres brute ; il renvoie désormais
-- une phrase en français, affichée telle quelle par les toasts de l'interface.

begin;

create or replace function public.csf_admin_assignment_duplicate_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Les mises à jour d'ordre (rang, mentor, révocation) ne créent pas de doublon.
  if tg_op = 'UPDATE'
     and new.member_id = old.member_id
     and new.role = old.role
     and new.championship_id is not distinct from old.championship_id then
    return new;
  end if;

  if new.revoked_at is not null then
    return new;
  end if;

  if exists (
    select 1 from public.csf_admin_assignments a
    where a.member_id = new.member_id
      and a.role = new.role
      and a.championship_id is not distinct from new.championship_id
      and a.revoked_at is null
      and a.id is distinct from new.id
  ) then
    raise exception 'CSFMMPH: %',
      case new.role
        when 'principal' then 'ce membre est déjà ADM principal.'
        when 'council' then 'ce membre fait déjà partie du conseil.'
        else 'ce membre est déjà ADM de ce championnat.'
      end
      using errcode = 'unique_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists csf_admin_assignment_duplicate_guard on public.csf_admin_assignments;
create trigger csf_admin_assignment_duplicate_guard
  before insert or update on public.csf_admin_assignments
  for each row execute function public.csf_admin_assignment_duplicate_guard();

commit;

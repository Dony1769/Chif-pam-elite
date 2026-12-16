-- Arcade 2.0 — capturer les tickets réglés hors cp_game_results (biometric, laser).
BEGIN;

CREATE OR REPLACE FUNCTION public.cp_arcade_capture_ticket()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mult numeric;
BEGIN
  IF NEW.status NOT IN ('settled', 'expired') THEN
    RETURN NEW;
  END IF;
  v_mult := CASE WHEN coalesce(NEW.stake_cp, 0) > 0
    THEN round(coalesce(NEW.payout_cp, 0)::numeric / NEW.stake_cp, 2)
    ELSE 0 END;
  PERFORM public._cp_arcade_capture(
    NEW.user_id,
    NEW.game,
    'cp_result',
    'ticket:' || NEW.id::text,
    NEW.stake_cp,
    NEW.payout_cp,
    v_mult,
    NULL
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cp_arcade_capture_ticket ON public.cp_game_tickets;
CREATE TRIGGER cp_arcade_capture_ticket
  AFTER UPDATE OF status ON public.cp_game_tickets
  FOR EACH ROW
  WHEN (NEW.status IN ('settled', 'expired'))
  EXECUTE FUNCTION public.cp_arcade_capture_ticket();

REVOKE ALL ON FUNCTION public.cp_arcade_capture_ticket() FROM PUBLIC, anon;

COMMIT;

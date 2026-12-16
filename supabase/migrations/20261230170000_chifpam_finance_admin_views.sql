-- ChifPam Next — vues administratives du grand livre
-- Date: 2026-12-30

BEGIN;

CREATE OR REPLACE FUNCTION public.finance_list_pending_earnings(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'creator_id', e.creator_id,
    'creator', c.display_name,
    'amount', e.amount,
    'created_at', e.created_at,
    'event_reference', r.reference,
    'event_date', r.occurred_on
  ) ORDER BY e.created_at DESC), '[]'::jsonb)
  FROM (
    SELECT * FROM public.creator_earnings
     WHERE status = 'pending'
     ORDER BY created_at DESC
     LIMIT greatest(1, least(coalesce(p_limit, 50), 200))
  ) e
  JOIN public.creator_accounts c ON c.id = e.creator_id
  LEFT JOIN public.revenue_events r ON r.id = e.event_id
  WHERE public.is_admin();
$$;

CREATE OR REPLACE FUNCTION public.finance_revenue_by_source()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'source', source,
    'gross', gross,
    'net', net,
    'creator', creator,
    'users', users,
    'platform', platform
  ) ORDER BY gross DESC), '[]'::jsonb)
  FROM (
    SELECT e.source,
           sum(e.gross_amount) AS gross,
           sum(a.net_amount) AS net,
           sum(a.creator_share) AS creator,
           sum(a.user_share) AS users,
           sum(a.platform_share) AS platform
      FROM public.revenue_events e
      LEFT JOIN public.revenue_allocations a ON a.event_id = e.id
     GROUP BY e.source
  ) s
  WHERE public.is_admin();
$$;

REVOKE ALL ON FUNCTION public.finance_list_pending_earnings(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.finance_revenue_by_source() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finance_list_pending_earnings(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finance_revenue_by_source() TO authenticated;

COMMIT;

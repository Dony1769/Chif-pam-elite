# CSFMMPH — Audit, diagnostic et plan d'intégration (Phase 1)

Date : 2026-12-09 · Branche de travail : base `main` (commit `3d47483`)

---

## 1. Diagnostic du projet existant

### 1.1 Stack vérifiée
| Élément | Constat |
|---|---|
| Framework | Next.js (App Router, `src/app`), React 19, TypeScript strict |
| Auth / Base de données | **Supabase** (`@supabase/ssr` + `@supabase/supabase-js`) — c'est LA base de données du projet |
| Migrations SQL | `supabase/migrations/` (~100 fichiers, RLS systématique) |
| UI | Tailwind v4, CSS custom (`portal.css`), lucide-react, framer-motion, recharts |
| Hébergement | Vercel (`vercel.json` avec un cron existant) |
| Tests | Jest (`jest.config.ts`) + `npm run typecheck` |

### 1.2 Page de sélection des plateformes
- Fichier : `src/app/page.tsx` — portail « DOORS » (ChifPam → `/accueil`, FC Career 27 → `/fc-career`).
- Styles : `src/app/portal.css`. Emblèmes SVG : `src/components/portal/`.
- ✅ **Troisième carte CSFMMPH ajoutée** (voir §5).

### 1.3 Authentification existante (réutilisable)
- Session Supabase via cookies SSR : `src/lib/server-supabase.ts` (`supabaseServer()`), `src/app/auth`.
- Vérification admin serveur : `src/server/admin/auth.ts` → `requireAdminSession()` lit `auth.getUser()` puis `profiles.role` (**côté serveur, jamais depuis le navigateur**).
- Table `profiles` avec contrainte `role IN ('client','admin','agent')` (migration `20260914210000_p2p_agent_market.sql`).
- **Conclusion : aucune deuxième authentification n'est nécessaire.** La CSFMMPH réutilisera la session Supabase existante ; les rôles CSFMMPH seront stockés dans des tables dédiées (jamais dans `profiles.role`, pour ne pas modifier ChifPam).

### 1.4 Persistance disponible
- Supabase Postgres = stockage persistant, multi-utilisateurs, déjà provisionné et utilisé par ChifPam et FC Career.
- Constraints respectés : aucun nouveau service payant, aucun localStorage comme source de vérité, rien qui suppose un système de fichiers Vercel persistant.
- Limites Vercel à vérifier avant Phase 6 : taille de DB Supabase du plan actuel, nombre de connexions — à confirmer avec vous (aucune action prise).

### 1.5 Conventions observées
- Routes publiques hors `/client` (FC Career vit dans `/fc-career`), espaces protégés sous noindex via `next.config.ts` (headers).
- Server Actions dans `src/app/actions`, accès données dans `src/repositories` / `src/server`, services dans `src/services`, validators dans `src/validators`.
- Sécurité : sanitisation + HMAC dans `src/lib/security.ts`, RLS PostgreSQL partout.

---

## 2. Modèle de données proposé (Phase 2 — en attente de votre validation)

Préfixe unique `csf_` pour isoler la CSFMMPH sans toucher aux tables existantes. Schéma relationnel :

```
csf_admin_assignments (user_id → auth.users, role: 'principal'|'conseil'|'championnat',
                       championship_id nullable, granted_by, granted_at, revoked_at)
csf_admin_permissions (assignment_id, permission_key, granted_by)   -- permissions complémentaires du conseil
csf_community_members (user_id, pseudo_fc_mobile, photo_url, account_ref, status: actif|inactif|suspendu|ancien, joined_at)
csf_championships (name, slug UNIQUE permanent, description, logo_url, status, created_at)  -- jamais supprimés
csf_formats (name, kind: aller_simple|aller_retour|elimination_directe|groupes|groupes_ko|aller_retour_ko|custom,
             config jsonb figé à la création de la saison)
csf_seasons (championship_id → csf_championships, format_snapshot jsonb ← copie immuable du format,
             season_number, status: a_venir|inscriptions|en_cours|suspendu|termine|archive, start/end dates)
csf_season_participants (season_id, member_id, UNIQUE (season_id, member_id))
csf_matches (season_id, round_label, home_member_id, away_member_id, scheduled_at,
             status: programme|attente|en_cours|resultat_soumis|valide|contesté|reporte|forfait|annule)
csf_match_results (match_id, home_score, away_score, validated_by, validated_at, superseded  -- corrections traçables)
csf_result_corrections (result_id, old_score, new_score, author_id, reason, at)
csf_result_disputes (match_id, raised_by, reason, status, resolved_by, resolution_note)
csf_player_statistics (member_id, season_id, mj, v, n, d, bp, bc — recalculées depuis les résultats VALIDÉS uniquement)
csf_trophies (name, image_url, description, category)
csf_trophy_awards (trophy_id, member_id, season_id, awarded_by, awarded_at)
csf_announcements (title, body, author_id, published_at)
csf_audit_logs (actor_id, actor_role_snapshot, action, entity_type, entity_id,
                old_values jsonb, new_values jsonb, reason, at)  -- append-only : INSERT+SELECT only en RLS
```

Décisions clés :
- **Format snapshot** : chaque saison copie la configuration du format → une modification ultérieure du format ne rétroagit jamais.
- **Corrections de score** : l'ancien résultat est conservé (`superseded`), la correction journalisée avec auteur/date/justification.
- **Audit log append-only** : même un ADM principal ne peut ni UPDATE ni DELETE (politique RLS) ; suppression logique uniquement ailleurs.
- **ADM principaux** : identité insérée par migration SQL (ou via procédure exécutée par service_role), jamais auto-attribuable ; un `principal` ne peut être révoqué que par un autre `principal`, et le système refuse la révocation du dernier principal.
- **RLS** : lecture publique des données validées ; écritures uniquement via RPC `security definer` avec garde interne `auth.uid()` + rôle (même pattern que le P2P existant). Les routes API/Server Actions appellent `supabaseServer()` + vérification de rôle CSFMMPH **à chaque opération**.

## 3. Architecture applicative proposée

```
src/app/csfmmph/            pages publiques (+ /admin réservé, noindex ajouté)
src/app/api/csfmmph/...     routes API (vérification serveur obligatoire)
src/app/actions/csfmmph/    Server Actions
src/lib/csfmmph/            types, constantes, validations
src/server/csfmmph/auth.ts  requireCsfRole('principal'|'conseil'|championshipId)
src/services/csfmmph/       moteur de formats, calendrier, classements, statistiques
src/repositories/csfmmph/   accès données Supabase
supabase/migrations/        2026xxxx_csf_*.sql (schéma + RLS + RPC)
```
Moteur de FC Career non touché ; séparation interface / règles métier / données respectée.

## 4. Plan d'exécution (phases validées avec vous à chaque jalon)

| Phase | Contenu | Statut |
|---|---|---|
| 1 | Audit + ce rapport | ✅ fait |
| 2 | Validation du modèle de données + stratégie de stockage | ⏳ **attend votre accord** |
| 3 | Carte CSFMMPH + coquilles de pages | ✅ fait (cette livraison) |
| 4 | Interface publique complète (données réelles) | à venir |
| 5 | Administration 3 niveaux (migrations RLS + `requireCsfRole`) | à venir |
| 6–10 | Championnats/formats → joueurs → matchs → classements/trophées → archives/audit | à venir |
| 11–12 | Tests sécurité/fonctionnels, typecheck, build, déploiement | à venir |

## 5. Livrables de cette première étape (code)

- `src/app/page.tsx` : troisième porte **CSFMMPH** (identité dorée, responsive 3→2→1 colonnes).
- `src/components/portal/CsfmmphEmblem.tsx` : écusson SVG (couronne + ballon + or).
- `src/app/csfmmph/` : accueil public + championnats / joueurs / classements / trophées / archives / portail admin (coquilles honnêtes : aucune fausse donnée, aucun faux classement affiché).
- `src/app/csfmmph/csfmmph.css` : design system sombre/or dédié.
- `next.config.ts` : `/csfmmph/admin/*` ajouté au noindex.
- Aucune table créée, aucune écriture activée, aucun service externe connecté, aucune modification de ChifPam/FC Career.

## 6. Questions ouvertes (blocantes pour la Phase 2)

1. **Identifiants des ADM principaux** : merci de me fournir les emails/user_ids Supabase des propriétaires/fondateurs (ils seront insérés par migration, jamais par le navigateur).
2. Confirmez-vous **Supabase comme base de la CSFMMPH** (recommandation forte : oui — seule solution persistante déjà présente, gratuite sur votre plan actuel) ?
3. Préférez-vous des **RPC SQL** (comme le module P2P) ou des **Server Actions** épaisses pour les opérations d'écriture ? Recommandation : RPC pour scores/classements/audits (intégrité transactionnelle), Server Actions minces au-dessus.
4. Combien de joueurs max par championnat (pour valider le moteur de calendrier) ?

⚠️ Conformément à votre consigne : aucune opération d'écriture définitive n'a été implémentée avant votre validation du §2.

# CSFMMPH — notifications push

Notifications système (barre de notification Android, centre de notifications
iPhone), pas des notifications internes au site. Elles arrivent même quand le
site est fermé.

## Ce qui déclenche une alerte

| Événement | Destinataires | Déclencheur |
| --- | --- | --- |
| Communiqué publié | tous les abonnés | `csf_announcements.status = 'published'` |
| Inscriptions ouvertes | tous les abonnés | `csf_championships.status = 'registration_open'` |
| Résultat validé | les deux joueurs du match | `csf_match_results.validated_at` renseigné |
| Saison clôturée | les participants de la saison | `csf_seasons.status = 'completed'` |

## Architecture

```
action admin ──► RPC ──► déclencheur SQL ──► csf_push_outbox
                                                   │
                        after() côté serveur ──────┤
                        cron quotidien (rattrapage)┘
                                                   ▼
                              /api/csfmmph/push/dispatch
                                       web-push + VAPID
                                                   ▼
                                     csf_push_subscriptions
```

- La base ne fait qu'empiler des lignes : un déclencheur qui échoue ne fait
  jamais échouer la clôture d'une saison.
- L'envoi réseau est immédiat (`after()` dans `src/server/csfmmph/push-kick.ts`),
  avec un cron quotidien en filet de sécurité.
- Les abonnements morts (404/410) sont supprimés automatiquement.
- Une ligne n'est clôturée que si **aucun** appareil visé n'a échoué. Sinon elle
  reste en file, `attempts` augmente et `last_error` garde la dernière erreur :
  elle repart au prochain envoi, jusqu'à 5 tentatives (`csf_push_max_attempts()`).
  Une ligne sans abonné est clôturée tout de suite : personne ne la recevra jamais.
- Le sort de chaque ligne est écrit en une fois par `csf_push_settle(jsonb)`,
  réservée à `service_role`. Si la fonction manque (migration en retard), le
  serveur se rabat sur la clôture des seules lignes livrées : aucune notification
  n'est renvoyée deux fois.

## Variables d'environnement (Vercel, Production et Preview)

| Variable | Rôle |
| --- | --- |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | clé publique, exposée au navigateur |
| `VAPID_PRIVATE_KEY` | clé privée, serveur uniquement |
| `PUSH_API_TOKEN` | jeton optionnel de `/api/csfmmph/push/dispatch` |
| `CRON_SECRET` | jeton du cron Vercel : il l'envoie lui-même en `Authorization: Bearer` |

**Règle des jetons.** La route de diffusion accepte **toute variable configurée**
(`PUSH_API_TOKEN` et/ou `CRON_SECRET`), sans préséance : ajouter
`PUSH_API_TOKEN` ne peut donc pas invalider le `CRON_SECRET` que le cron envoie.
Ne jamais définir `PUSH_API_TOKEN` en croyant y remplacer `CRON_SECRET` : c'est
`CRON_SECRET` que Vercel Cron présente, et c'est lui qui doit rester en place.

`/api/push` (route historique ChifPam, envoi direct vers `push_subscriptions`)
reste **fermée** : elle exige `PUSH_API_TOKEN` et répond 401 tant qu'il est
absent. C'est voulu — aucun appelant ne doit pouvoir déclencher une notification
au nom de la plateforme. Le service CSFMMPH passe par la file et
`/api/csfmmph/push/dispatch`.

Génération, si les clés n'existent pas encore :

```bash
npx web-push generate-vapid-keys
```

Changer de clé VAPID invalide tous les abonnements existants : chaque player
doit réactiver ses alertes. Ne la régénérer qu'en cas de fuite.

Contrôler la paire en production (l'API Vercel ne la déchiffre que par variable,
`decrypt=true` sur `/v1/projects/<projet>/env/<id>`) : une clé publique de 65
octets préfixés `0x04`, une clé privée de 32 octets, et la publique redonne la
privée multipliée par le générateur P-256.

```bash
node -e "
const c=require('node:crypto'), pub=Buffer.from(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,'base64url'),
  priv=Buffer.from(process.env.VAPID_PRIVATE_KEY,'base64url'), e=c.createECDH('prime256v1');
e.setPrivateKey(priv); console.log('paire conforme :', e.getPublicKey().equals(pub));"
```

`/csfmmph/admin/push` signale d'ailleurs une clé mal collée (guillemets, retour à
la ligne, mauvaise longueur) avant tout envoi.

Si `PUSH_API_TOKEN` est absent, la route refuse tout appel (401) : c'est
volontaire. Vercel Cron envoie `Authorization: Bearer $CRON_SECRET` ; définir
`CRON_SECRET` fonctionne aussi.

## Administration

`/csfmmph/admin/push` (ADM principaux) répond à « pourquoi cette notification
n'est jamais arrivée ? » : abonnés, lignes en file, en échec, abandonnées,
livrées sur 24 h, dernières lignes avec leur `last_error`, et deux actions.

| Action | Effet |
| --- | --- |
| Envoyer la file | vide la file tout de suite, sans attendre le cron de 04:00 UTC |
| Relancer | remet une ligne en échec à zéro (`attempts`, `last_error`, `sent_at`) et écrit une trace d'audit |

RPC correspondantes (migration `20261229120000`) : `csf_push_status()`,
`csf_push_recent(p_limit)`, `csf_push_retry(p_id)` — toutes réservées aux ADM
principaux, aucune écriture directe sur la table.

## Vérification

```bash
# la route refuse les appels anonymes
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://www.chifpam.com/api/csfmmph/push/dispatch   # 401

# envoi manuel
curl -s -H "Authorization: Bearer $PUSH_API_TOKEN" -X POST https://www.chifpam.com/api/csfmmph/push/dispatch
# {"sent":n,"failed":0,"removed":0,"rows":n,"retrying":0,"configured":true}
```

Base (PostgreSQL 17 + shim `auth.users`/`auth.uid()`), scénario complet :
souscription, communiqué, inscriptions, résultat validé, clôture, RLS.

```bash
psql -v ON_ERROR_STOP=1 -f supabase/tests/csfmmph_push_service.sql   # règlement, état, relance, droits
scripts/csfmmph-verify-local.sh                                       # toutes les migrations puis tous les tests
```

## Route historique `/api/push`

`src/app/api/push/route.ts` envoie vers l'ancienne table `push_subscriptions`.
Elle n'est plus alimentée par le webhook de la base (le déclencheur
`send_push_on_notification` appelle l'Edge Function `send-push`) et aucun appelant
du dépôt ne l'utilise. Elle exige désormais `PUSH_API_TOKEN` et **reste fermée
quand le jeton est absent** : un appel anonyme ne peut plus déclencher une
notification au nom de la plateforme. L'Edge Function `send-push`, déployée avec
`verify_jwt = false`, accepte encore les appels anonymes : à fermer côté Supabase
(secret partagé + en-tête dans le déclencheur) si le legacy ChifPam est conservé.

## Limites à connaître

- **iPhone/iPad** : Apple n'expose le push qu'à partir d'iOS 16.4, et seulement
  si le site est installé sur l'écran d'accueil. Le profil affiche la marche à
  suivre ; ce n'est pas contournable.
- **Android** : Chrome suffit, sans installation.
- L'autorisation est révocable par le player à tout moment ; le hook détecte le
  blocage et affiche la marche à suivre.
- Plan Vercel Hobby : un seul cron par jour. L'immédiateté vient de `after()`,
  le cron ne sert qu'au rattrapage.

## Ajouter un nouvel événement

1. Écrire un déclencheur qui appelle `public.csf_push_enqueue(...)` dans une
   nouvelle migration (`p_member_ids` à `null` = diffusion générale).
2. Choisir un `kind` court : il devient le regroupement de la notification.
3. Rien à faire côté serveur : la file est déjà vidée par le diffuseur.

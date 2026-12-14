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

## Variables d'environnement (Vercel, Production et Preview)

| Variable | Rôle |
| --- | --- |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | clé publique, exposée au navigateur |
| `VAPID_PRIVATE_KEY` | clé privée, serveur uniquement |
| `PUSH_API_TOKEN` | jeton attendu par `/api/csfmmph/push/dispatch` |

Génération, si les clés n'existent pas encore :

```bash
npx web-push generate-vapid-keys
```

Changer de clé VAPID invalide tous les abonnements existants : chaque player
doit réactiver ses alertes. Ne la régénérer qu'en cas de fuite.

Si `PUSH_API_TOKEN` est absent, la route refuse tout appel (401) : c'est
volontaire. Vercel Cron envoie `Authorization: Bearer $CRON_SECRET` ; définir
`CRON_SECRET` fonctionne aussi.

## Vérification

```bash
# la route refuse les appels anonymes
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://www.chifpam.com/api/csfmmph/push/dispatch   # 401

# envoi manuel
curl -s -H "Authorization: Bearer $PUSH_API_TOKEN" -X POST https://www.chifpam.com/api/csfmmph/push/dispatch
# {"sent":n,"failed":0,"removed":0,"rows":n,"configured":true}
```

Base (PostgreSQL 17 + shim `auth.users`/`auth.uid()`), scénario complet :
souscription, communiqué, inscriptions, résultat validé, clôture, RLS.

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

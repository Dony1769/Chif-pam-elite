export type CsfGuideStep = {
  selector?: string;
  title: string;
  body: string;
  cta?: { label: string; href: string };
};

export type CsfGuidePage = {
  label: string;
  intro: string;
  steps: CsfGuideStep[];
};

const ADMIN_HOME: CsfGuidePage = {
  label: 'Administration',
  intro: 'Votre cockpit. Tout ce qui sert souvent est en haut, le reste est rangé dans les pages dédiées.',
  steps: [
    {
      selector: '[data-csf-tour="admin-quick"]',
      title: 'Toutes les actions en un clic',
      body: 'Les raccourcis sont classés par usage. Ouvrez une action directement, sans descendre la page.',
    },
    {
      selector: '[data-csf-tour="admin-priority"]',
      title: 'Ce qui demande votre attention',
      body: 'Les candidatures et les résultats en attente sont regroupés ici. Traitez-les avant le reste.',
    },
    {
      selector: '[data-csf-tour="admin-championships"]',
      title: 'Vos championnats',
      body: 'Chaque carte ouvre directement la gestion de la compétition, des saisons et des matchs.',
    },
    {
      selector: '[data-csf-tour="admin-nav"]',
      title: 'La navigation reste avec vous',
      body: 'Ce bandeau reste visible pendant le défilement. Vous pouvez revenir à une autre partie de l’administration sans remonter.',
    },
  ],
};

const PAGES: Record<string, CsfGuidePage> = {
  '/csfmmph/admin': ADMIN_HOME,
  '/csfmmph/admin/applications': {
    label: 'Candidatures',
    intro: 'Acceptez, refusez ou placez un player en liste d’attente.',
    steps: [
      { selector: '[data-csf-tour="admin-filters"]', title: 'Filtrer', body: 'Filtrez par statut ou par saison pour retrouver un dossier rapidement.' },
      { selector: '[data-csf-tour="admin-list"]', title: 'Traiter les dossiers', body: 'Chaque carte montre le player, la saison et le club. Les décisions sont journalisées.' },
    ],
  },
  '/csfmmph/admin/results': {
    label: 'Résultats',
    intro: 'Les matchs qui attendent une validation ou une décision.',
    steps: [
      { selector: '[data-csf-tour="admin-results-list"]', title: 'File de validation', body: 'Ouvrez un match pour vérifier le score, valider, corriger ou traiter une contestation.' },
    ],
  },
  '/csfmmph/admin/championships': {
    label: 'Championnats',
    intro: 'Toutes les compétitions que vous pouvez gérer.',
    steps: [
      { selector: '[data-csf-tour="admin-championship-list"]', title: 'Ouvrir une compétition', body: 'Chaque carte donne accès aux saisons, participants, calendrier et classements.' },
    ],
  },
  '/csfmmph/admin/championships/new': {
    label: 'Nouveau championnat',
    intro: 'Créez une compétition permanente. Les saisons seront ajoutées ensuite.',
    steps: [
      { selector: '[data-csf-tour="admin-championship-form"]', title: 'Le formulaire essentiel', body: 'Renseignez le nom, le type et le niveau. Le niveau 1 correspond aux championnats principaux.' },
    ],
  },
  '/csfmmph/admin/seasons/new': {
    label: 'Nouvelle saison',
    intro: 'Une saison garde ses propres participants, matchs et archives.',
    steps: [
      { selector: '[data-csf-tour="admin-season-form"]', title: 'Créer la saison', body: 'Choisissez le championnat et le format, puis les dates. Les paramètres sont figés dans la saison.' },
    ],
  },
  '/csfmmph/admin/formats': {
    label: 'Formats',
    intro: 'Assemblez les phases d’une compétition.',
    steps: [
      { selector: '[data-csf-tour="format-builder"]', title: 'Constructeur', body: 'Ajoutez les phases, réglez les qualifiés et prévisualisez le plan avant de l’enregistrer.' },
      { selector: '[data-csf-tour="format-library"]', title: 'Bibliothèque', body: 'Les formats enregistrés sont réutilisables pour toutes les saisons suivantes.' },
    ],
  },
  '/csfmmph/admin/clubs': {
    label: 'Clubs',
    intro: 'Le catalogue des équipes réelles proposées aux players.',
    steps: [
      { selector: '[data-csf-tour="club-form"]', title: 'Ajouter un club', body: 'Le logo et les couleurs servent uniquement au catalogue. Le profil du player reste indépendant.' },
      { selector: '[data-csf-tour="club-library"]', title: 'Modifier un club', body: 'Ouvrez « Modifier » sur une carte pour mettre à jour ses informations.' },
    ],
  },
  '/csfmmph/admin/qualifications': {
    label: 'Qualifications',
    intro: 'Les passerelles entre les compétitions.',
    steps: [
      { selector: '[data-csf-tour="qualification-form"]', title: 'Créer une règle', body: 'Une position finale peut ouvrir une place directe ou un barrage dans une autre compétition.' },
      { selector: '[data-csf-tour="qualification-list"]', title: 'Vérifier les règles', body: 'Les règles actives sont appliquées automatiquement à la clôture des saisons.' },
    ],
  },
  '/csfmmph/admin/admins': {
    label: 'Administrateurs',
    intro: 'Nommez et révoquez les rôles avec une trace complète.',
    steps: [
      { selector: '[data-csf-tour="admin-grant"]', title: 'Nommer', body: 'Choisissez le membre, le rôle et le périmètre. Un ADM de championnat ne voit que ses compétitions.' },
      { selector: '[data-csf-tour="admin-assignments"]', title: 'Contrôler les accès', body: 'La liste montre les rôles actifs. Chaque révocation est conservée dans l’historique.' },
    ],
  },
  '/csfmmph/admin/announcements': {
    label: 'Actualités',
    intro: 'Publiez les communiqués officiels de la communauté.',
    steps: [
      { selector: '[data-csf-tour="announcement-form"]', title: 'Rédiger', body: 'Enregistrez en brouillon ou publiez directement. Le contenu apparaît dans Actualités.' },
      { selector: '[data-csf-tour="announcement-list"]', title: 'Suivre les publications', body: 'Les dernières publications et leur statut sont visibles juste en dessous.' },
    ],
  },
  '/csfmmph/admin/hall-of-fame': {
    label: 'Hall of Fame',
    intro: 'Une intronisation doit rester exceptionnelle et justifiée.',
    steps: [
      { selector: '[data-csf-tour="hall-form"]', title: 'Introniser', body: 'Choisissez le membre, la catégorie et rédigez la justification. L’entrée devient publique.' },
    ],
  },
  '/csfmmph/admin/audit': {
    label: 'Journal d’audit',
    intro: 'La trace de toutes les opérations sensibles.',
    steps: [
      { selector: '[data-csf-tour="audit-table"]', title: 'Lire les événements', body: 'Chaque ligne indique l’auteur, l’action, l’objet et la date. Le journal ne se modifie pas depuis l’interface.' },
    ],
  },
  '/csfmmph/admin/players': {
    label: 'Players',
    intro: 'Retrouvez un membre et ouvrez son histoire sportive.',
    steps: [
      { selector: '[data-csf-tour="admin-player-search"]', title: 'Rechercher', body: 'Cherchez par pseudonyme ou par code communauté.' },
      { selector: '[data-csf-tour="admin-player-list"]', title: 'Ouvrir un profil', body: 'Le profil public montre le palmarès, les statistiques et les participations.' },
    ],
  },
  '/csfmmph/championships': {
    label: 'Championnats',
    intro: 'Les compétitions permanentes et leurs éditions.',
    steps: [
      { selector: '[data-csf-tour="championships-list"]', title: 'Choisir un championnat', body: 'Ouvrez une compétition pour voir ses saisons, ses champions et son histoire.' },
    ],
  },
  '/csfmmph/players': {
    label: 'Players',
    intro: 'L’annuaire des identités permanentes de la communauté.',
    steps: [
      { selector: '[data-csf-tour="players-list"]', title: 'Découvrir un player', body: 'Chaque carte ouvre un profil public avec son palmarès, ses statistiques et ses participations.' },
    ],
  },
  '/csfmmph/rankings': {
    label: 'Classements',
    intro: 'Les podiums et classements calculés à partir des résultats validés.',
    steps: [
      { selector: '[data-csf-tour="rankings-list"]', title: 'Lire les podiums', body: 'Les classements n’utilisent que les matchs validés. Les saisons en attente restent signalées.' },
    ],
  },
  '/csfmmph/trophies': {
    label: 'Palmarès',
    intro: 'La galerie des trophées et distinctions de la communauté.',
    steps: [
      { selector: '[data-csf-tour="trophies-gallery"]', title: 'Explorer les trophées', body: 'Chaque distinction indique son bénéficiaire, sa compétition et sa saison.' },
    ],
  },
  '/csfmmph/hall-of-fame': {
    label: 'Hall of Fame',
    intro: 'Les légendes reconnues par des critères publics.',
    steps: [
      { selector: '[data-csf-tour="hall-criteria"]', title: 'Comprendre les critères', body: 'Palmarès vérifiable, longévité, impact communautaire et validation collégiale.' },
      { selector: '[data-csf-tour="hall-inductees"]', title: 'Les intronisés', body: 'Retrouvez les membres dont l’histoire a marqué la CSFMMPH.' },
    ],
  },
  '/csfmmph/records': {
    label: 'Livre des records',
    intro: 'Les limites historiques calculées à partir des données validées.',
    steps: [
      { selector: '[data-csf-tour="records-list"]', title: 'Consulter les records', body: 'Chaque record conserve son détenteur, sa valeur, sa date et la compétition concernée.' },
    ],
  },
  '/csfmmph/news': {
    label: 'Actualités',
    intro: 'Les communiqués officiels de la direction.',
    steps: [
      { selector: '[data-csf-tour="news-list"]', title: 'Lire les publications', body: 'Les annonces, calendriers et décisions officielles sont conservés ici.' },
    ],
  },
  '/csfmmph/inviter': {
    label: 'Inviter un player',
    intro: 'Partagez un lien d’inscription indépendant de ChifPam.',
    steps: [
      { selector: '[data-csf-tour="invite-panel"]', title: 'Partager le lien', body: 'Le lien ouvre directement l’inscription CSFMMPH. Aucun compte ChifPam n’est nécessaire.' },
    ],
  },
  '/csfmmph/dashboard': {
    label: 'Mon espace',
    intro: 'Votre identité, vos compétitions et vos notifications au même endroit.',
    steps: [
      { selector: '[data-csf-tour="dashboard-identity"]', title: 'Votre identité permanente', body: 'Votre pseudonyme et votre code communauté ne changent pas quand vous rejoignez une compétition.' },
      { selector: '[data-csf-tour="dashboard-actions"]', title: 'Vos raccourcis', body: 'Modifiez votre profil, consultez votre page publique ou ouvrez l’administration si vous y avez droit.' },
      { selector: '[data-csf-tour="dashboard-notifications"]', title: 'Vos notifications', body: 'Les invitations, validations et annonces importantes arrivent ici.' },
      { selector: '[data-csf-tour="dashboard-participations"]', title: 'Votre carrière', body: 'Chaque participation garde son propre logo et ses statistiques.' },
    ],
  },
  '/csfmmph/competitions': {
    label: 'Inscriptions',
    intro: 'Les compétitions ouvertes et vos candidatures.',
    steps: [
      { selector: '[data-csf-tour="competitions-list"]', title: 'Choisir une compétition', body: 'Ouvrez une saison pour voir le format, les places et déposer votre candidature.' },
    ],
  },
  '/csfmmph/profile': {
    label: 'Mon profil',
    intro: 'Votre identité publique et vos préférences.',
    steps: [
      { selector: '[data-csf-tour="profile-public"]', title: 'Informations publiques', body: 'Photo, nom complet et biographie sont visibles sur votre profil public.' },
      { selector: '[data-csf-tour="profile-guide"]', title: 'Guide de prise en main', body: 'Activez ou désactivez le guide automatique. Le bouton d’aide reste disponible sur chaque page.' },
    ],
  },
};

export function guideForPath(pathname: string): CsfGuidePage {
  if (PAGES[pathname]) return PAGES[pathname];
  if (pathname.startsWith('/csfmmph/players/')) {
    return {
      label: 'Profil du player',
      intro: 'L’histoire sportive complète d’un membre de la communauté.',
      steps: [
        { selector: '#palmares', title: 'Le palmarès', body: 'Trophées, finales et distinctions remportés au fil des saisons.' },
        { selector: '#statistiques', title: 'Les statistiques', body: 'Matchs, victoires, buts et taux de réussite calculés à partir des résultats validés.' },
        { selector: '#historique', title: 'L’historique', body: 'Chaque participation conserve son championnat, sa saison et son logo.' },
      ],
    };
  }
  if (pathname.startsWith('/csfmmph/championships/')) {
    return {
      label: 'Championnat',
      intro: 'L’histoire et les éditions d’une compétition permanente.',
      steps: [
        { selector: '#saisons', title: 'Les saisons', body: 'Chaque édition conserve ses participants, ses résultats et son champion.' },
        { selector: '#csf-contenu h1', title: 'L’identité du championnat', body: 'Le nom, le format et les champions historiques restent consultables.' },
      ],
    };
  }
  if (pathname.startsWith('/csfmmph/seasons/')) {
    return {
      label: 'Saison',
      intro: 'Une édition complète : classement, calendrier et archives.',
      steps: [
        { selector: '.csf-jump-nav', title: 'Naviguer dans la saison', body: 'Accédez directement au classement, aux buteurs, au calendrier et au classement final.' },
        { selector: '#classement', title: 'Le classement', body: 'Le classement est calculé uniquement à partir des résultats validés.' },
        { selector: '#calendrier', title: 'Le calendrier', body: 'Chaque match affiche son statut et son résultat officiel.' },
      ],
    };
  }
  if (pathname.startsWith('/csfmmph/matches/')) {
    return {
      label: 'Match',
      intro: 'La feuille de match et son statut de validation.',
      steps: [
        { selector: '#csf-contenu h1', title: 'Le match', body: 'Vérifiez les deux players, le score et le statut avant de contester un résultat.' },
      ],
    };
  }
  if (pathname.startsWith('/csfmmph/news/')) {
    return {
      label: 'Communiqué',
      intro: 'Une publication officielle de la CSFMMPH.',
      steps: [
        { selector: '.csf-article', title: 'Lire le communiqué', body: 'Les annonces officielles restent consultables dans les archives.' },
      ],
    };
  }
  if (pathname.startsWith('/csfmmph/admin/championships/') && pathname !== '/csfmmph/admin/championships/new') {
    return {
      label: 'Gestion du championnat',
      intro: 'Les saisons, les participants et les matchs de cette compétition.',
      steps: [
        { selector: '#csf-contenu h1', title: 'Le championnat', body: 'Cette page rassemble les saisons et les outils de gestion de la compétition.' },
        { selector: '[data-csf-tour="season-panel"]', title: 'La saison active', body: 'Choisissez une saison pour gérer ses participants, son calendrier et ses résultats.' },
      ],
    };
  }
  if (pathname.startsWith('/csfmmph/admin')) {
    return {
      label: 'Administration',
      intro: 'Utilisez le bandeau de navigation pour changer d’outil à tout moment.',
      steps: [
        { selector: '[data-csf-tour="admin-nav"]', title: 'Navigation administration', body: 'Tous les outils sont accessibles depuis ce bandeau, sans revenir en haut de la page.' },
        { selector: '#csf-contenu h1', title: 'Cette page', body: 'Le bouton d’aide reste disponible en bas à droite pour revoir ce guide.' },
      ],
    };
  }
  return {
    label: 'Cette page',
    intro: 'Retrouvez ici les repères essentiels de cette page.',
    steps: [
      { selector: '#csf-contenu h1', title: 'Vous êtes ici', body: 'Le titre indique la page courante. Utilisez le menu pour changer de section.' },
      { selector: '[data-csf-tour="guide-help"]', title: 'Besoin d’aide ?', body: 'Ce bouton ouvre le guide de la page courante, même après la période d’accueil.' },
    ],
  };
}

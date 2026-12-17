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
  intro: 'Votre cockpit : les urgences en haut, les outils de gestion ensuite. Chaque action est un bouton explicite, jamais un geste caché.',
  steps: [
    {
      selector: '[data-csf-tour="admin-quick"]',
      title: 'Toutes les actions en un clic',
      body: 'Les raccourcis sont classés par usage : candidatures, résultats, championnats, « Clubs et logos » et saison. Ouvrez une action directement, sans descendre la page.',
    },
    {
      selector: '[data-csf-tour="admin-priority"]',
      title: 'Ce qui demande votre attention',
      body: 'Les candidatures à traiter et les résultats en attente de validation sont regroupés ici. Traitez-les avant le reste : ils bloquent les joueurs.',
    },
    {
      selector: '[data-csf-tour="admin-championships"]',
      title: 'Vos championnats',
      body: 'Chaque carte ouvre la gestion de la compétition : saisons, participants, clubs, logos, calendrier et résultats.',
      cta: { label: 'Ouvrir les championnats', href: '/csfmmph/admin/championships' },
    },
    {
      selector: '[data-csf-tour="admin-nav"]',
      title: 'La navigation reste avec vous',
      body: 'Ce bandeau reste visible pendant le défilement. Il donne accès à tous les outils sans remonter la page.',
    },
  ],
};

const ADMIN_CHAMPIONSHIP: CsfGuidePage = {
  label: 'Gestion du championnat',
  intro: 'Une fiche par player pour son club et son logo, le catalogue des clubs de la saison, puis le calendrier. La saison avance seule : plus de bouton pour lancer ou clôturer.',
  steps: [
    {
      selector: '[data-csf-tour="admin-season-jump"]',
      title: 'Le sommaire de la saison',
      body: 'Ces liens vont directement aux sections : « Clubs et logos », « Clubs autorisés », « Classement » et « Matchs ».',
    },
    {
      selector: '[data-csf-tour="admin-participants"]',
      title: 'Club et logo de chaque player',
      body: 'Pour chaque participant, une fiche affiche son club actuel et son logo. C’est ici que la direction choisit un club pour un player déjà inscrit et qu’elle change son logo.',
    },
    {
      selector: '[data-csf-tour="admin-participant-club"]',
      title: 'Choisir le club d’un player déjà inscrit',
      body: 'Ouvrez la liste « Club de NOM », choisissez un club autorisé dans la saison, puis cliquez sur « Affecter ce club ». Les clubs déjà pris affichent le nom du joueur et ne sont pas sélectionnables. Le bouton « Retirer le club » détache le club sans supprimer le player.',
    },
    {
      selector: '[data-csf-tour="admin-participant-logo"]',
      title: 'Changer le logo du championnat',
      body: 'Cliquez sur « Choisir une image » (JPEG, PNG ou WebP, 2 Mo maximum). L’image devient le logo du player dans ce championnat : elle apparaît dans le classement et les matchs pour toute la communauté, mais jamais sur son profil. « Retirer le logo » revient au logo par défaut.',
    },
    {
      selector: '[data-csf-tour="admin-participant-replace"]',
      title: 'Remplacer un player en cours de saison',
      body: 'Choisissez le player entrant, indiquez le motif puis validez. L’équipe garde son club, son logo et toutes ses statistiques : seul le player change. Réservé aux ADM principaux.',
    },
    {
      selector: '[data-csf-tour="admin-season-clubs"]',
      title: 'Clubs autorisés dans la saison',
      body: 'Cochez les clubs que cette saison accepte, puis enregistrez. Un club déjà attribué ne peut pas être retiré, et la liste reste modifiable tant que le calendrier n’est pas généré.',
    },
    {
      selector: '#matchs',
      title: 'Calendrier et résultats',
      body: 'Plus bas, chaque match se programme, se saisit et se valide depuis sa carte. Le classement en direct se met à jour après chaque validation.',
    },
  ],
};

const PAGES: Record<string, CsfGuidePage> = {
  '/csfmmph': {
    label: 'Accueil',
    intro: 'La vitrine de la fédération : compétitions en cours, prochains matchs et patrimoine.',
    steps: [
      {
        selector: '[data-csf-tour="home-hero"]',
        title: 'Le portail',
        body: 'Le bandeau d’accueil présente la saison en cours. Les boutons mènent aux championnats, aux inscriptions et à votre espace personnel.',
        cta: { label: 'Voir les inscriptions ouvertes', href: '/csfmmph/competitions' },
      },
      {
        selector: '[data-csf-tour="home-championships"]',
        title: 'Les championnats',
        body: 'Chaque carte ouvre un championnat : classement de la saison, calendrier, résultats et historique des éditions.',
      },
      {
        selector: '[data-csf-tour="home-heritage"]',
        title: 'Le patrimoine',
        body: 'Trophées, records et hall of fame sont calculés à partir des résultats validés. Ils ne sont jamais saisis à la main.',
      },
    ],
  },
  '/csfmmph/championships': {
    label: 'Championnats',
    intro: 'Toutes les compétitions permanentes de la CSFMMPH.',
    steps: [
      {
        selector: '[data-csf-tour="championships-list"]',
        title: 'Choisir un championnat',
        body: 'Une carte par compétition, avec son statut et ses éditions. Ouvrez-la pour voir le classement de la saison en cours et l’historique.',
      },
      {
        selector: '#csf-contenu h1',
        title: 'Compétitions permanentes',
        body: 'Un championnat ne disparaît jamais : chaque saison ajoute une édition et conserve ses résultats.',
      },
    ],
  },
  '/csfmmph/competitions': {
    label: 'Inscriptions',
    intro: 'Les compétitions ouvertes et l’état de vos candidatures.',
    steps: [
      {
        selector: '[data-csf-tour="competitions-list"]',
        title: 'Choisir une compétition',
        body: 'Ouvrez une saison pour voir le format, les places restantes et les clubs encore disponibles, puis déposez votre candidature.',
      },
      {
        selector: '#csf-contenu h1',
        title: 'Suivre vos candidatures',
        body: 'Vos dossiers en attente, acceptés ou refusés restent visibles ici. Une acceptation crée automatiquement votre participation.',
      },
    ],
  },
  '/csfmmph/dashboard': {
    label: 'Mon espace',
    intro: 'Votre identité, vos compétitions et vos notifications au même endroit.',
    steps: [
      {
        selector: '[data-csf-tour="dashboard-identity"]',
        title: 'Votre identité permanente',
        body: 'Votre pseudonyme et votre code communauté ne changent pas quand vous rejoignez une compétition. Votre avatar reste votre photo personnelle.',
      },
      {
        selector: '[data-csf-tour="dashboard-actions"]',
        title: 'Vos raccourcis',
        body: 'Modifiez votre profil, consultez votre page publique, invitez un player ou ouvrez l’administration si vous y avez droit.',
      },
      {
        selector: '[data-csf-tour="dashboard-notifications"]',
        title: 'Vos notifications',
        body: 'Invitations, validations de résultats et annonces importantes arrivent ici. Un badge signale ce que vous n’avez pas encore lu.',
      },
      {
        selector: '[data-csf-tour="dashboard-participations"]',
        title: 'Votre carrière',
        body: 'Chaque participation garde son propre logo et ses statistiques, saison par saison. Le club de la saison s’affiche sous votre nom dans le classement.',
      },
    ],
  },
  '/csfmmph/profile': {
    label: 'Mon profil',
    intro: 'Votre identité publique et vos préférences.',
    steps: [
      {
        selector: '[data-csf-tour="profile-public"]',
        title: 'Informations publiques',
        body: 'Photo, nom complet et biographie sont visibles sur votre profil public. Le pseudonyme et le code communauté, eux, ne changent jamais.',
      },
      {
        selector: '[data-csf-tour="profile-guide"]',
        title: 'Guide de prise en main',
        body: 'Activez ou désactivez le guide automatique. Le bouton « Aide » reste disponible en bas de chaque page pour revoir ce guide quand vous voulez.',
      },
    ],
  },
  '/csfmmph/players': {
    label: 'Players',
    intro: 'L’annuaire des membres de la communauté.',
    steps: [
      {
        selector: '[data-csf-tour="players-list"]',
        title: 'Parcourir les players',
        body: 'Chaque membre est permanent : une seule identité pour toutes ses compétitions. Ouvrez un profil pour voir son palmarès et ses statistiques.',
      },
    ],
  },
  '/csfmmph/trophies': {
    label: 'Trophées',
    intro: 'Les distinctions décernées saison par saison.',
    steps: [
      {
        selector: '[data-csf-tour="trophies-gallery"]',
        title: 'La galerie',
        body: 'Chaque trophée conserve son détenteur, sa saison et son championnat. Les archives sont figées.',
      },
    ],
  },
  '/csfmmph/hall-of-fame': {
    label: 'Hall of fame',
    intro: 'Les légendes reconnues par la fédération.',
    steps: [
      {
        selector: '[data-csf-tour="hall-criteria"]',
        title: 'Comment une légende est reconnue',
        body: 'Les critères sont publics : titres, régularité et impact. Ils sont calculés à partir des résultats validés, pas décidés au cas par cas.',
      },
      {
        selector: '[data-csf-tour="hall-inductees"]',
        title: 'Les intronisés',
        body: 'Chaque fiche rappelle la saison, la date et le motif de l’intronisation.',
      },
    ],
  },
  '/csfmmph/records': {
    label: 'Livre des records',
    intro: 'Les limites historiques de la communauté.',
    steps: [
      {
        selector: '[data-csf-tour="records-list"]',
        title: 'Consulter les records',
        body: 'Chaque record conserve son détenteur, sa valeur, sa date et la compétition concernée. Un record n’est jamais effacé, il est battu.',
      },
    ],
  },
  '/csfmmph/news': {
    label: 'Actualités',
    intro: 'Les communiqués officiels de la direction.',
    steps: [
      {
        selector: '[data-csf-tour="news-list"]',
        title: 'Lire les publications',
        body: 'Annonces, calendriers et décisions officielles restent archivés ici, même après la fin de la saison.',
      },
    ],
  },
  '/csfmmph/inviter': {
    label: 'Inviter un player',
    intro: 'Partagez un lien d’inscription indépendant de ChifPam.',
    steps: [
      {
        selector: '[data-csf-tour="invite-panel"]',
        title: 'Partager le lien',
        body: 'Le lien ouvre directement l’inscription CSFMMPH. Aucun compte ChifPam n’est nécessaire et les données restent séparées.',
      },
    ],
  },
  '/csfmmph/login': {
    label: 'Connexion',
    intro: 'Retrouvez votre espace CSFMMPH.',
    steps: [
      {
        selector: '[data-csf-tour="auth-form"]',
        title: 'Se connecter',
        body: 'Utilisez votre e-mail et votre mot de passe CSFMMPH. Ce compte est indépendant de votre compte ChifPam.',
      },
    ],
  },
  '/csfmmph/register': {
    label: 'Inscription',
    intro: 'Créez votre identité de player.',
    steps: [
      {
        selector: '[data-csf-tour="auth-form"]',
        title: 'Créer un compte',
        body: 'Choisissez un pseudonyme et un mot de passe solide. Votre code communauté est généré automatiquement et reste permanent.',
      },
    ],
  },
  '/csfmmph/admin': ADMIN_HOME,
  '/csfmmph/admin/applications': {
    label: 'Candidatures',
    intro: 'Acceptez, refusez ou placez un player en liste d’attente.',
    steps: [
      {
        selector: '[data-csf-tour="admin-filters"]',
        title: 'Filtrer',
        body: 'Filtrez par statut ou par saison pour retrouver un dossier. Le club demandé est affiché : un club déjà pris est signalé.',
      },
      {
        selector: '[data-csf-tour="admin-list"]',
        title: 'Traiter les dossiers',
        body: 'Chaque carte montre le player, la saison et le club. Acceptez pour créer la participation, ou refusez avec un motif. Chaque décision est journalisée.',
      },
    ],
  },
  '/csfmmph/admin/results': {
    label: 'Résultats',
    intro: 'Les matchs qui attendent une validation ou une décision.',
    steps: [
      {
        selector: '[data-csf-tour="admin-results-list"]',
        title: 'File de validation',
        body: 'Un match passe par trois états : en attente, ouvert, terminé. « Laisser en cours » garde un score provisoire tant que le match n’est pas fini ; « Terminer » valide le résultat. Seuls les résultats terminés entrent dans le classement.',
      },
    ],
  },
  '/csfmmph/admin/championships': {
    label: 'Championnats',
    intro: 'Toutes les compétitions que vous pouvez gérer.',
    steps: [
      {
        selector: '[data-csf-tour="admin-championship-list"]',
        title: 'Ouvrir un championnat',
        body: 'Chaque ligne mène à la gestion : saisons, participants, clubs, logos et calendrier.',
      },
      {
        selector: '[data-csf-tour="admin-championship-form"]',
        title: 'Créer un championnat',
        body: 'Nom, identifiant, format et niveau. Le championnat devient permanent dès sa création.',
      },
    ],
  },
  '/csfmmph/admin/championships/new': {
    label: 'Nouveau championnat',
    intro: 'Créez une compétition permanente.',
    steps: [
      {
        selector: '[data-csf-tour="admin-championship-form"]',
        title: 'Le formulaire',
        body: 'Renseignez le nom, l’identifiant public et le format. Vous pourrez ensuite créer les saisons et rattacher les clubs.',
      },
    ],
  },
  '/csfmmph/admin/clubs': {
    label: 'Catalogue des clubs',
    intro: 'Les équipes réelles que les players peuvent incarner.',
    steps: [
      {
        selector: '[data-csf-tour="club-library"]',
        title: 'Le catalogue',
        body: 'Chaque club garde son nom, son pays et son logo. Un club inactif n’est plus proposé aux inscriptions.',
      },
      {
        selector: '[data-csf-tour="club-form"]',
        title: 'Créer ou modifier un club',
        body: 'Ajoutez un club, importez son logo puis activez-le. Les logos restent historiques même si le club change de nom.',
      },
    ],
  },
  '/csfmmph/admin/season': {
    label: 'Saison',
    intro: 'Le cycle complet : inscriptions, calendriers automatiques, clôture et intronisation.',
    steps: [
      {
        selector: '[data-csf-tour="cycle-overview"]',
        title: 'Où en est la saison',
        body: 'Cet aperçu indique l’étape du cycle : inscriptions, compétition, phases finales ou clôture.',
      },
      {
        selector: '[data-csf-tour="cycle-championships"]',
        title: 'Les championnats du cycle',
        body: 'Chaque championnat principal a sa saison. La compétition dont le nom contient « Champions » reçoit les qualifiés.',
      },
      {
        selector: '[data-csf-tour="cycle-setup"]',
        title: 'Ouvrir l’édition suivante',
        body: 'Choisissez le libellé, la capacité et les qualifiés. La création clôture automatiquement la saison précédente ; les calendriers se génèrent dès que l’effectif est complet et la saison se clôture à son dernier match validé.',
      },
    ],
  },
  '/csfmmph/admin/palmares': {
    label: 'Palmarès historique',
    intro: 'Une fiche par player : ses titres par championnat, avec les actions sur place. Plus de tableau à parcourir.',
    steps: [
      {
        selector: '[data-csf-tour="legacy-honour-toolbar"]',
        title: 'Trouver un player en une ligne',
        body: 'La recherche couvre le pseudonyme, le code, le championnat et la distinction. Le filtre de championnat restreint la fiche à cette compétition ; le tri classe par nom, par nombre de titres ou par dernier ajout.',
      },
      {
        selector: '[data-csf-tour="legacy-honour-form"]',
        title: 'Ajouter ou corriger un titre',
        body: 'La saisie reste repliée pour laisser la liste visible. Le total qui résultera de l’opération s’affiche avant d’enregistrer : « Ajouter » empile, « Définir le total » corrige une saisie.',
      },
      {
        selector: '[data-csf-tour="legacy-honour-list"]',
        title: 'Agir sans défiler',
        body: 'Ouvrez la fiche d’un player : chaque titre porte « +1 », « Corriger » et « Supprimer ». Le bouton « Ajouter un titre à … » ouvre la saisie déjà remplie pour ce player.',
      },
    ],
  },
  '/csfmmph/admin/players': {
    label: 'Players',
    intro: 'Les membres permanents de la communauté.',
    steps: [
      {
        selector: '[data-csf-tour="admin-player-search"]',
        title: 'Rechercher',
        body: 'Cherchez par pseudonyme ou code communauté pour retrouver un membre en quelques secondes.',
      },
      {
        selector: '[data-csf-tour="admin-player-list"]',
        title: 'Gérer un player',
        body: 'Un player est un membre permanent : son identité ne change pas d’une compétition à l’autre. Les logos de participation se règlent championnat par championnat.',
      },
    ],
  },
  '/csfmmph/admin/admins': {
    label: 'Droits',
    intro: 'Qui peut gérer quoi.',
    steps: [
      {
        selector: '[data-csf-tour="admin-assignments"]',
        title: 'Les rôles en place',
        body: 'Un rôle principal gère tout, un rôle council aide à la décision, un rôle championnat est limité à une compétition.',
      },
      {
        selector: '[data-csf-tour="admin-grant"]',
        title: 'Accorder un rôle',
        body: 'Choisissez le membre, le rôle et le championnat concerné. Une révocation est toujours tracée dans le journal.',
      },
    ],
  },
  '/csfmmph/admin/announcements': {
    label: 'Annonces',
    intro: 'Les communiqués visibles par toute la communauté.',
    steps: [
      {
        selector: '[data-csf-tour="announcement-list"]',
        title: 'Les publications',
        body: 'Chaque annonce peut être épinglée et archivée. Elle reste consultable dans les actualités.',
      },
      {
        selector: '[data-csf-tour="announcement-form"]',
        title: 'Publier',
        body: 'Rédigez le titre et le contenu, puis publiez. La publication est immédiate pour tous les players.',
      },
    ],
  },
  '/csfmmph/admin/audit': {
    label: 'Journal',
    intro: 'Chaque action sensible est enregistrée, regroupée par journée.',
    steps: [
      {
        selector: '[data-csf-tour="audit-table"]',
        title: 'Lire le journal',
        body: 'Les changements de club, de logo, de résultat et de droits sont conservés avec leur auteur et leur heure, sous un séparateur par journée (« Aujourd’hui », « Hier », puis la date). Le journal est immuable.',
      },
      {
        selector: '[data-csf-tour="audit-search"]',
        title: 'Retrouver une opération',
        body: 'La recherche couvre l’auteur, l’action, l’objet et la justification : tapez un pseudonyme, « correct » ou un motif pour isoler les lignes concernées. « Détail » affiche les valeurs avant et après.',
      },
    ],
  },
  '/csfmmph/admin/hall-of-fame': {
    label: 'Hall of fame',
    intro: 'Les intronisations décidées par la direction.',
    steps: [
      {
        selector: '[data-csf-tour="hall-form"]',
        title: 'Introniser une légende',
        body: 'Sélectionnez le membre et la saison, puis rédigez le motif. L’intronisation est définitive et apparaît immédiatement sur la page publique.',
      },
      {
        selector: '[data-csf-tour="admin-hall-list"]',
        title: 'Les légendes',
        body: 'Chaque fiche conserve la saison, la date et le motif de l’intronisation.',
      },
      {
        selector: '#csf-contenu h1',
        title: 'Les critères publics',
        body: 'Les critères affichés sur la page publique rappellent la méthode : titres, régularité et impact, calculés depuis les résultats validés.',
      },
    ],
  },
  '/csfmmph/admin/bootstrap': {
    label: 'Amorçage',
    intro: 'Créer le premier compte principal.',
    steps: [
      {
        selector: '#csf-contenu h1',
        title: 'Premier administrateur',
        body: 'Cet écran ne sert qu’au démarrage : il crée le compte principal quand aucun rôle n’existe encore.',
      },
      {
        selector: '.csf-card',
        title: 'Le formulaire',
        body: 'Pseudonyme, e-mail et mot de passe. Une fois le compte créé, cette page ne peut plus être utilisée.',
      },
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
        {
          selector: '#historique',
          title: 'L’historique',
          body: 'Chaque participation conserve son championnat, sa saison, son club et son logo de championnat. Le logo de participation ne remplace jamais l’avatar personnel.',
        },
      ],
    };
  }

  if (pathname.startsWith('/csfmmph/championships/') && pathname.endsWith('/history')) {
    return {
      label: 'Histoire du championnat',
      intro: 'Toutes les éditions terminées, dans l’ordre.',
      steps: [
        {
          selector: '[data-csf-tour="championship-history"]',
          title: 'Les archives',
          body: 'Chaque édition conserve son champion, son podium et ses statistiques. Les archives sont figées, sauf correction de résultat justifiée par un ADM tant que la saison suivante n’est pas lancée.',
        },
      ],
    };
  }

  if (pathname.startsWith('/csfmmph/championships/')) {
    return {
      label: 'Championnat',
      intro: 'L’histoire et l’édition en cours d’une compétition permanente.',
      steps: [
        {
          selector: '[data-csf-tour="championship-standings"]',
          title: 'Le classement',
          body: 'Seuls les résultats validés comptent. Le club du player s’affiche sous son pseudonyme, avec son logo de championnat.',
        },
        {
          selector: '.csf-actions',
          title: 'Les raccourcis',
          body: 'Ouvrez l’historique ou la saison en cours. Si vous gérez ce championnat, le bouton « Gérer clubs et logos » apparaît ici.',
          cta: { label: 'Voir les championnats', href: '/csfmmph/championships' },
        },
        {
          selector: '.csf-tabs',
          title: 'Histoire & archives',
          body: 'L’onglet « Histoire & archives » conserve chaque édition clôturée avec ses participants, ses résultats et son champion.',
        },
      ],
    };
  }

  if (pathname.startsWith('/csfmmph/seasons/') && pathname.endsWith('/ceremony')) {
    return {
      label: 'Cérémonie',
      intro: 'Le palmarès officiel d’une saison clôturée.',
      steps: [
        {
          selector: '[data-csf-tour="ceremony-podium"]',
          title: 'Le podium officiel',
          body: 'Le podium vient de la finale pour un format à élimination, sinon du classement final. Les distinctions sont figées à la clôture.',
        },
        {
          selector: '#csf-contenu h1',
          title: 'Partager',
          body: 'Chaque page possède ses liens de partage. La cérémonie reste consultable après la saison.',
        },
      ],
    };
  }

  if (pathname.startsWith('/csfmmph/seasons/')) {
    return {
      label: 'Saison',
      intro: 'Une édition complète : classement, buteurs, calendrier et archives.',
      steps: [
        {
          selector: '.csf-jump-nav',
          title: 'Naviguer dans la saison',
          body: 'Accédez directement aux phases, au classement, aux buteurs et au calendrier sans faire défiler la page.',
        },
        {
          selector: '#classement',
          title: 'Le classement',
          body: 'Calculé uniquement à partir des résultats validés. Si vous gérez ce championnat, chaque ligne propose un bouton « Club / logo » pour affecter un club ou changer le logo du player.',
        },
        {
          selector: '#calendrier',
          title: 'Le calendrier',
          body: 'Chaque match affiche son statut, son score officiel et son lien vers la feuille de match.',
        },
        {
          selector: '.csf-hero',
          title: 'La direction',
          body: 'Le bouton « Clubs et logos » de l’en-tête ouvre la gestion complète du championnat : une fiche par player, club et logo.',
        },
      ],
    };
  }

  if (pathname.startsWith('/csfmmph/competitions/')) {
    return {
      label: 'Candidature',
      intro: 'Déposer ou suivre votre candidature pour cette saison.',
      steps: [
        {
          selector: '[data-csf-tour="application-form"]',
          title: 'Choisir un club',
          body: 'Les clubs encore libres sont proposés. Un club déjà réservé pour la saison n’est pas disponible : choisissez-en un autre ou attendez sa libération.',
        },
        {
          selector: '#csf-contenu h1',
          title: 'Suivre votre dossier',
          body: 'Une candidature acceptée crée votre participation. Vous pouvez retirer votre candidature tant qu’elle n’est pas acceptée.',
        },
      ],
    };
  }

  if (pathname.startsWith('/csfmmph/matches/')) {
    return {
      label: 'Match',
      intro: 'La feuille de match et son statut de validation.',
      steps: [
        {
          selector: '[data-csf-tour="match-sheet"]',
          title: 'Le match',
          body: 'Vérifiez les deux players, les clubs, le score et le statut. Le logo affiché est celui du championnat concerné.',
        },
        {
          selector: '#csf-contenu h1',
          title: 'Contester un résultat',
          body: 'En cas d’erreur, ouvrez une contestation avec un motif. La direction tranche et corrige si nécessaire ; la correction est journalisée.',
        },
      ],
    };
  }

  if (pathname.startsWith('/csfmmph/news/')) {
    return {
      label: 'Communiqué',
      intro: 'Une publication officielle de la CSFMMPH.',
      steps: [
        {
          selector: '.csf-article',
          title: 'Lire le communiqué',
          body: 'Les annonces officielles restent consultables dans les archives, même après la clôture de la saison.',
        },
      ],
    };
  }

  if (pathname.startsWith('/csfmmph/admin/championships/') && pathname !== '/csfmmph/admin/championships/new') {
    return ADMIN_CHAMPIONSHIP;
  }

  if (pathname.startsWith('/csfmmph/admin')) {
    return {
      label: 'Administration',
      intro: 'Utilisez le bandeau de navigation pour changer d’outil à tout moment.',
      steps: [
        {
          selector: '[data-csf-tour="admin-nav"]',
          title: 'Navigation administration',
          body: 'Tous les outils sont accessibles depuis ce bandeau, sans revenir en haut de la page.',
        },
        {
          selector: '#csf-contenu h1',
          title: 'Cette page',
          body: 'Le bouton « Aide » en bas de page rouvre ce guide à tout moment, même après la période d’accueil.',
        },
      ],
    };
  }

  return {
    label: 'Cette page',
    intro: 'Retrouvez ici les repères essentiels de cette page.',
    steps: [
      {
        selector: '#csf-contenu h1',
        title: 'Vous êtes ici',
        body: 'Le titre indique la page courante. Utilisez le menu pour changer de section.',
      },
      {
        selector: '[data-csf-tour="guide-help"]',
        title: 'Besoin d’aide ?',
        body: 'Ce bouton ouvre le guide de la page courante, même après la période d’accueil.',
      },
    ],
  };
}

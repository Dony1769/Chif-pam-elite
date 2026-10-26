/** Guides éditoriaux de ChifPam (contenu original, indexable). */
export type Guide = {
  slug: string;
  title: string;
  description: string;
  minutes: number;
  updated: string;
  sections: { h: string; p: string[] }[];
};

export const GUIDES: Guide[] = [
  {
    slug: "debuter-carriere-joueur",
    title: "Débuter une carrière de joueur : les 10 premières semaines",
    description: "Comment bien démarrer sa carrière de joueur dans FC Career 27 : création du joueur, premier club, temps de jeu, objectifs et pièges à éviter.",
    minutes: 6,
    updated: "2026-10-26",
    sections: [
      { h: "Créer un joueur cohérent", p: [
        "Le poste que tu choisis décide de tout ce qui suit : les notes qui comptent, les clubs qui te recrutent et les objectifs qu'on te donne. Un attaquant vit de sa frappe et de sa vitesse, un milieu de sa passe et de sa vision, un défenseur de son placement et de ses duels. Au départ, répartis tes points dans les trois notes principales de ton poste plutôt que de viser un joueur moyen partout.",
        "Prends aussi le temps de régler l'apparence, le numéro et le pied fort. Ces détails ne changent pas les statistiques, mais ils rendent le joueur reconnaissable dans les cinématiques et les cartes que le jeu génère après les belles performances."] },
      { h: "Le premier club : viser le temps de jeu, pas le prestige", p: [
        "Beaucoup de débutants signent dans le plus gros club proposé et passent la saison sur le banc. Or un jeune progresse surtout en jouant : chaque match titulaire apporte de l'expérience, fait monter la forme et améliore la confiance du coach. Regarde la concurrence à ton poste avant de signer : si trois joueurs mieux notés que toi sont devant, ton temps de jeu sera faible.",
        "Un club modeste qui te promet un statut de titulaire est souvent un meilleur départ qu'un grand club où tu serais cinquième choix. Tu pourras toujours viser plus haut au mercato suivant."] },
      { h: "Lire les objectifs de la saison", p: [
        "Le club te fixe des objectifs : nombre de matchs, de buts ou de passes décisives, note moyenne minimale. Ils servent de boussole. Les atteindre augmente la confiance du coach et ta réputation, ce qui améliore les propositions de contrat et les revenus de sponsors.",
        "Si un objectif te paraît trop dur, ne force pas : une série de mauvais matchs peut te faire perdre ta place. Mieux vaut une saison régulière qu'une saison de sprints suivis d'une blessure."] },
      { h: "Gérer les semaines", p: [
        "Chaque semaine, tu choisis ton entraînement, tu lis ta messagerie et tu joues le match. Alterne charge et récupération : un joueur fatigué joue moins bien et se blesse plus souvent. Si ta fatigue dépasse un niveau élevé, mieux vaut une séance légère qu'un enchaînement qui t'obligera à manquer des rencontres.",
        "Pense aussi à ta vie hors du terrain. Un logement correct, une famille stable et un train de vie raisonnable améliorent le moral et la récupération. C'est l'objet de notre guide sur l'argent et le patrimoine."] },
      { h: "Les erreurs classiques", p: [
        "Dépenser tout son salaire dès la première semaine, refuser toutes les discussions avec le coach, changer de club à chaque fenêtre de transfert sans raison, ou négliger la forme physique. Une carrière réussie se construit sur plusieurs saisons : sois patient, régulier, et tire parti des informations que le jeu te donne."] },
    ],
  },
  {
    slug: "notes-des-joueurs-et-matchs",
    title: "Comment les notes des joueurs influencent un match",
    description: "Passe, dribble, défense, frappe, vitesse : comprendre l'effet réel de chaque note sur les passes, les duels et les tirs dans FC Career 27.",
    minutes: 6,
    updated: "2026-10-26",
    sections: [
      { h: "Un match n'est pas un tirage au sort", p: [
        "Dans FC Career 27, un match se joue possession par possession. À chaque action, le moteur regarde qui a le ballon, qui est autour de lui et quelles sont les notes de chacun. Ce n'est pas un simple résultat tiré selon la force des équipes : la façon dont les joueurs se déplacent et se passent le ballon dépend directement de leurs statistiques.",
        "Résultat : une équipe de bons passeurs construit de vraies séquences, alors qu'une équipe physique mais technique limitée perd plus souvent le ballon."] },
      { h: "La passe", p: [
        "Un joueur avec une bonne note de passe voit plus loin, choisit plus souvent un partenaire démarqué et ose les passes vers l'avant. Un joueur faible joue court et en sécurité, ou se trompe. Sa passe est aussi plus facile à intercepter, surtout si elle est longue ou si le receveur est entouré de défenseurs.",
        "Le positionnement compte autant que la note : un partenaire marqué de près est un pari risqué, un partenaire seul est une passe sûre."] },
      { h: "Le dribble et la conduite de balle", p: [
        "Un bon dribbleur conserve le ballon plus longtemps, avance sur le terrain et gagne davantage de duels face à un défenseur. Un joueur peu technique qui s'obstine à dribbler perd le ballon et offre une contre-attaque. Dans l'animation du match, tu vois ces tacles et ces duels, avec le défenseur qui récupère le ballon."] },
      { h: "La défense", p: [
        "La défense agit sur deux plans : couper les lignes de passe et gagner les duels. Une défense bien notée intercepte plus de ballons et rend les tirs adverses moins dangereux, parce qu'un attaquant pressé tire avec moins d'espace. La note est comparée à celle de l'adversaire : une défense moyenne face à de très bons attaquants subira."] },
      { h: "La frappe et la vitesse", p: [
        "La frappe détermine la qualité d'un tir : un attaquant bien noté transforme une occasion en but plus souvent, et les meilleurs tireurs tentent aussi leur chance de loin. La vitesse règle à la fois les courses à l'écran et la capacité à partir dans le dos d'une défense.",
        "Garde en tête que les notes agissent ensemble : un équilibre vaut souvent mieux qu'une seule statistique très haute."] },
    ],
  },
  {
    slug: "argent-patrimoine-carriere",
    title: "Argent, impôts et patrimoine : gérer sa vie de footballeur",
    description: "Salaire, impôts, train de vie, immobilier, placements et île privée : le guide de la gestion financière du joueur dans FC Career 27.",
    minutes: 7,
    updated: "2026-10-26",
    sections: [
      { h: "Du salaire brut à l'argent disponible", p: [
        "Chaque semaine, ton salaire est versé sur ton compte. Le jeu en retire environ 25 % d'impôts et 5 % de commission d'agent, puis tes dépenses de train de vie et l'entretien de tes biens. Ce qui reste est ton gain réel. Ce système rend les décisions plus intéressantes : un gros contrat ne rend pas riche automatiquement."] },
      { h: "Choisir son train de vie", p: [
        "Quatre niveaux existent : modeste, confortable, star et excès. Un train de vie plus élevé augmente le moral et la visibilité, mais coûte cher. Le niveau « excès » fatigue le joueur et finit par faire baisser la confiance du coach. Un style de vie adapté à ton salaire évite d'être à découvert."] },
      { h: "Immobilier et biens à louer", p: [
        "Tu peux acheter un logement, une voiture ou un immeuble de rapport. Un logement de qualité améliore ton moral et ta récupération ; un immeuble loué rapporte un revenu chaque semaine. Chaque bien a un coût d'entretien et une valeur qui évolue : la pierre résiste mieux que les véhicules, qui se déprécient."] },
      { h: "Placements : livret, indice, crypto", p: [
        "Le livret rapporte autour de 2,5 % par an sans risque. Le fonds indiciel vise environ 7 % par an, avec des fluctuations. Les cryptomonnaies promettent plus mais peuvent perdre la moitié de leur valeur en quelques semaines. Le marché est identique pour tous les placements dans ta partie : c'est la patience, pas la chance, qui fait la différence.",
        "Règle simple : garde une réserve de sécurité, place le reste sur le long terme et ne mise en crypto que ce que tu peux perdre."] },
      { h: "Les actifs de prestige", p: [
        "Yacht, jet privé, île privée, restaurant, marque de vêtements ou académie de football : ces biens demandent une réputation minimale. L'île te permet de partir en vacances gratuitement à l'intersaison. Les affaires, elles, génèrent des revenus mais comportent des charges."] },
      { h: "Éviter le découvert", p: [
        "Si ton compte passe dans le rouge, le jeu intervient pour te protéger : il vend d'abord tes placements, passe ton train de vie en « modeste », puis peut vendre ton bien le moins cher. Mieux vaut anticiper en gardant une marge."] },
    ],
  },
  {
    slug: "carriere-manager-effectif-tactique",
    title: "Carrière manager : construire un effectif et une tactique",
    description: "Recruter, composer son onze, choisir une tactique et gérer le vestiaire : les bases du mode manager de FC Career 27.",
    minutes: 6,
    updated: "2026-10-26",
    sections: [
      { h: "Faire l'état des lieux", p: [
        "Avant d'acheter quoi que ce soit, analyse ton effectif : âge moyen, niveau par poste, joueurs en fin de contrat et profondeur de banc. Un bon manager repère d'abord les postes sans remplaçant fiable. Une équipe forte en attaque mais fragile derrière se fait battre par des équipes plus équilibrées."] },
      { h: "Le budget et les salaires", p: [
        "Le budget transferts et la masse salariale sont deux limites distinctes. On peut avoir de l'argent pour acheter un joueur et pourtant ne pas pouvoir payer son salaire. Surveille les deux avant de négocier, et garde de la marge pour les prolongations."] },
      { h: "Choisir une tactique adaptée à ses joueurs", p: [
        "Un pressing intense demande des joueurs endurants et rapides. Un jeu de possession demande des passeurs fiables. Une défense basse avec des contres convient à une équipe solide et rapide devant. Choisir une tactique que ton effectif ne peut pas appliquer est l'erreur la plus fréquente."] },
      { h: "La composition et la gestion de la forme", p: [
        "Aligne le onze le plus en forme, pas forcément le mieux noté. Fais tourner pendant les périodes chargées : la fatigue augmente le risque de blessure. Garde un œil sur les cartons et les suspensions avant les gros matchs."] },
      { h: "Le vestiaire", p: [
        "Un joueur important laissé sur le banc trop longtemps devient mécontent. Parle-lui, promets-lui du temps de jeu ou accepte son départ. Le moral collectif influence les résultats : les séries de victoires l'améliorent, les défaites répétées le fragilisent."] },
    ],
  },
  {
    slug: "mercato-contrats-negociation",
    title: "Mercato et contrats : négocier sans se faire piéger",
    description: "Prolongation, transfert, clause, salaire et durée : comment négocier un contrat dans FC Career 27 et choisir le bon moment pour changer de club.",
    minutes: 5,
    updated: "2026-10-26",
    sections: [
      { h: "Connaître sa valeur", p: [
        "Ton agent et le club se basent sur ton niveau, ton âge, ton temps de jeu récent et ta réputation. Plus tu enchaînes de bonnes performances, plus ton pouvoir de négociation augmente. Négocier au bon moment, après une série de beaux matchs, change nettement le résultat."] },
      { h: "La prolongation", p: [
        "À l'approche de la fin de ton contrat, le club te propose de prolonger. Tu peux accepter, contre-proposer ou attendre. Une contre-offre raisonnable est souvent acceptée, mais une exigence trop élevée peut fermer la discussion. Selon ton attitude, le club peut aussi te proposer un rôle différent."] },
      { h: "Changer de club", p: [
        "Un transfert peut accélérer ta progression ou la ralentir. Demande-toi si le nouveau club te donnera du temps de jeu, si son style te convient et si le projet sportif est crédible. Un club prestigieux avec une forte concurrence peut te faire perdre un an."] },
      { h: "Salaire, durée, primes", p: [
        "Un salaire élevé sur une courte durée donne de la liquidité ; un contrat long protège contre les blessures et la baisse de forme. Les primes de buts ou de titularisation sont intéressantes pour un joueur très actif. N'oublie pas que 25 % de tes gains partent en impôts."] },
      { h: "Les rumeurs", p: [
        "La presse du jeu publie des rumeurs de transfert. Certaines sont fondées, d'autres non. Elles servent d'indicateur : si plusieurs clubs te suivent, tu es en position de force."] },
    ],
  },
  {
    slug: "forme-moral-fatigue-recuperation",
    title: "Forme, moral, fatigue : garder son joueur performant",
    description: "Comment la forme, la fatigue, le moral et les blessures évoluent dans FC Career 27, et comment organiser entraînements et repos.",
    minutes: 5,
    updated: "2026-10-26",
    sections: [
      { h: "Quatre jauges à surveiller", p: [
        "La forme mesure ton niveau du moment, la fatigue ton usure physique, le moral ton état d'esprit et la confiance du coach le temps de jeu que tu peux espérer. Elles interagissent : un joueur fatigué perd en forme, un joueur en forme prend confiance, un joueur confiant joue mieux."] },
      { h: "Organiser la semaine", p: [
        "Un entraînement intensif fait progresser mais fatigue. Après un match important ou une série de rencontres rapprochées, privilégie une séance légère. Avant un grand match, mieux vaut arriver reposé que de viser un gain de quelques points."] },
      { h: "Éviter les blessures", p: [
        "Le risque augmente avec la fatigue. Les blessures légères coûtent une ou deux semaines, les graves plusieurs mois. Une préparation mesurée et une bonne récupération sont plus efficaces que n'importe quelle gestion après coup."] },
      { h: "L'influence de la vie privée", p: [
        "Un logement confortable, un couple stable et des vacances à l'intersaison améliorent le moral et la récupération. À l'inverse, un train de vie excessif ou des soucis financiers dégradent les performances. Le jeu traite ta vie hors du terrain comme une vraie partie de ta carrière."] },
    ],
  },
  {
    slug: "selection-nationale-euro-coupe-du-monde",
    title: "Sélection nationale, Euro et Coupe du monde : y accéder",
    description: "Comment être appelé en équipe nationale dans FC Career 27, choisir sa nation et briller dans les grands tournois.",
    minutes: 5,
    updated: "2026-10-26",
    sections: [
      { h: "Être appelé", p: [
        "La sélection dépend de ton niveau relatif à ta nation, de ta forme récente et de ton temps de jeu. Un joueur titulaire en club, en bonne forme, a bien plus de chances qu'un joueur qui n'enchaîne pas les matchs."] },
      { h: "Choisir sa nation", p: [
        "Selon tes origines, tu peux avoir plusieurs nations possibles. Une grande nation offre plus de prestige mais plus de concurrence ; une nation moyenne permet parfois d'être titulaire plus tôt et de disputer davantage de matchs internationaux."] },
      { h: "Les grands tournois", p: [
        "L'Euro et la Coupe du monde sont les sommets d'une carrière. Les compétitions réunissent des phases de groupes, puis des matchs à élimination directe pouvant se terminer aux tirs au but. Ta réputation et tes sponsors augmentent après une belle performance."] },
      { h: "Préparer un tournoi", p: [
        "Arrive en forme et sans fatigue. Anticipe la saison de club pour éviter de te blesser juste avant. Une bonne gestion du calendrier fait la différence entre un joueur absent et un joueur décisif."] },
    ],
  },
  {
    slug: "comprendre-un-match-statistiques",
    title: "Lire un match : tirs, occasions, possession et notes",
    description: "Comment interpréter les statistiques d'un match de FC Career 27 : tirs, occasions, possession, note du joueur et rapport de match.",
    minutes: 5,
    updated: "2026-10-26",
    sections: [
      { h: "Au-delà du score", p: [
        "Un résultat peut être trompeur : une équipe peut gagner 1-0 en ayant subi, ou perdre malgré une domination. Les statistiques du rapport de match aident à comprendre ce qui s'est réellement passé."] },
      { h: "Tirs, tirs cadrés et occasions", p: [
        "Le nombre de tirs mesure la pression offensive ; les tirs cadrés, la précision ; les grosses occasions, la qualité de création. Une équipe qui tire beaucoup de loin n'est pas forcément dangereuse. Comparer ces trois chiffres est plus parlant que le seul nombre de tirs."] },
      { h: "La possession et les passes", p: [
        "Une forte possession ne garantit pas la victoire. Ce qui compte, c'est ce que l'équipe en fait : passes vers l'avant, entrées dans la surface, ballons récupérés haut. Les équipes qui défendent bas et jouent en contre ont souvent peu de possession mais beaucoup de danger."] },
      { h: "La note du joueur", p: [
        "Ta note combine buts, passes décisives, passes réussies, duels gagnés et erreurs. Un défenseur peut obtenir une excellente note sans marquer, simplement en gagnant ses duels. Suivre ta note moyenne sur plusieurs matchs te dit si ton rôle est adapté."] },
      { h: "Quoi en tirer", p: [
        "Si tu perds de nombreux ballons, travaille ta technique ou joue plus simplement. Si tu tires peu, demande plus de ballons dans la surface ou change de rôle. Utilise le rapport de match comme un outil de progression."] },
    ],
  },
];

export const guideBySlug = (slug: string) => GUIDES.find(g => g.slug === slug);

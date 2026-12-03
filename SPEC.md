# $WERGILD — Cahier des charges & Direction artistique

Nov 11, 2026 · @L'empereur

## Vue d'ensemble

$WERGILD est un memecoin Solana dont le token sert d'armée dans un jeu de conquête en ligne. La carte est une carte ancienne sur parchemin que cinq Bannières médiévales se disputent. Une règle résume tout : **plus tu détiens de tokens, plus ta Bannière s'étend ; si tu vends, ton territoire s'efface.**

**Le nom.** Dans le droit anglo-saxon, le wergild (« prix de l'homme ») était la valeur en argent d'une personne, que l'on payait pour réparer un meurtre. C'est le principe du jeu : chaque token vaut une part de guerrier. Le slogan : « Every token has a price in blood. »

Le jeu crée la demande. On achète pour attaquer, pour défendre et pour faire gagner son clan, pas parce qu'on promet que le prix va monter.

### Objectifs du site

- Comprendre le jeu en moins de 30 secondes, sans lire de règles.
- Rejoindre une faction et poser ses premiers soldats en moins de 2 minutes après connexion du wallet.
- Afficher une carte vivante qui change toutes les heures et qu'on a envie de capturer en écran.

### Périmètre du MVP

| Dans le MVP | Plus tard |
| --- | --- |
| Carte, factions, déploiement et retrait de soldats | Chat intégré (Telegram au début) |
| Connexion wallet et lecture des soldes on-chain | Application mobile native |
| Score horaire, classements, saisons de 14 jours | Récompenses en tokens aux gagnants (à valider juridiquement) |
| Événements programmés par l'admin | Cartes de formes différentes selon les saisons |
| Archives des saisons passées (Hall of Fame) | Badges NFT de vétéran |

### Comment utiliser ce doc avec Claude Code

1. Exporte ce doc en Markdown et place-le à la racine du projet sous le nom `SPEC.md`.
2. Crée un fichier `CLAUDE.md` qui contient une seule ligne : « Lis SPEC.md avant toute tâche. Les règles du jeu et la DA qui y figurent font foi. »
3. Suis le plan de build de la section 8, une étape à la fois, en collant les prompts fournis. Teste chaque étape avant de passer à la suivante.

Les valeurs chiffrées (taille de la carte, soldats par token, plafonds) sont des points de départ. Elles sont toutes regroupées dans un seul fichier de config pour être réglées après les premiers tests.

## Direction artistique : « les Bannières »

Le site a l'allure d'un vieux grimoire de guerre : fond charbon, filets et ornements dorés, parchemin vieilli, et cinq bannières héraldiques verticales. Les blasons et les devises sont 100 % originaux, ce qui donne au projet une identité propre et évite tout problème de droits. Le slogan : **«** Every token has a price in blood. » (FR : « Chaque token a un prix du sang. »)

Règle d'or de lisibilité : **ce qui est jeu est gravé à la plume, ce qui est interface est net.** La carte, les bannières et les événements ont un style ancien. Les boutons, les chiffres et les panneaux restent propres et lisibles.

### Les cinq Bannières

| Bannière (traduction) | Blason | Couleurs de la bannière | Devise | Terre d'origine |
| --- | --- | --- | --- | --- |
| The Goblins (les Gobelins) | Une tête de gobelin à couronne de pointes sur deux dagues croisées | Vert-de-gris et or sur noir | « All that glitters is ours » | The Gnawing Pits : fosses et galeries qui rongent la terre |
| The Changelings (les enfants échangés par les fées) | Un berceau vide sous un croissant de lune | Argent sur vert sylve | « We were never yours » | The Cradle Fen : marais brumeux des fées |
| The Knaves (les Fripons) | Un masque fendu et une clé | Or sur pourpre | « Nothing belongs to anyone » | Knave's Hollow : ville basse nichée dans un creux |
| The Unburied (les Sans-Sépulture) | Un crâne couronné sur deux pelles de fossoyeur croisées | Os sur noir | « No grave can hold us » | The Weeping Barrows : tumulus qui pleurent |
| The Wretches (les Misérables) | Une fourche et une torche croisées | Rouille et encre sur parchemin | « We are the many » | The Burnt Fields : plaines incendiées |

Chaque Bannière a sa personnalité, pour attirer un type de joueur. Les Wretches parlent aux petits holders, les Goblins aux chasseurs de gains rapides, les Changelings aux vétérans patients, les Knaves aux opportunistes, et les Unburied à ceux qui reviennent toujours après un dump. C'est de la saveur, pas des règles différentes : dans le MVP, toutes les Bannières jouent avec les mêmes règles.

### Le design d'une bannière

- **Format** vertical d'environ 1 × 3,5, avec le bas en pointe.
- **Cadre** : double filet doré et ornements en filigrane dans les angles.
- **Haut** : le blason, gravé en style taille-douce.
- **Centre** : la devise en capitales Cinzel, avec un petit ornement au-dessus et en dessous.
- **Bas** : une vignette de la terre d'origine (galeries, forêt, marais…) qui se fond dans le fond.
- **Fonds** : trois styles alternés pour la variété (noir, couleur de la Bannière, parchemin), avec une texture de tissu légère.
- **Animation** : la bannière ondule très doucement, comme un tissu suspendu.

Où on voit les bannières : sur `/join`, une planche illustrée par Bannière (`public/factions/plates/`), l'une sous l'autre, avec le vrai texte en HTML dans la colonne de parchemin de droite (nom, devise, terre d'origine, joueurs jurés, points de la saison, part de force, « — » avant le lancement, et le bouton « Swear to this Banner », « Your Banner » ou « Closed to newcomers » au-delà de 35 %) ; sur mobile, le texte passe sous l'image ; en en-tête de chaque page de Bannière, en miniatures en haut de la carte, et sur le classement, où chaque bannière descend plus ou moins bas selon ses points.

### La carte

- **Support** : l'illustration public/map/world@4x.webp (6344 × 3968), en style gravure, avec un continent entouré de mer. Le canvas tient compte du devicePixelRatio pour rester net sur écran Retina.
- **Cases** : une grille de 48 × 30 cases posée sur l'illustration, visible seulement sur la case survolée. Un masque terre/mer rend la mer et le fleuve injouables ; les ponts sont jouables.
- **Les 5 terres d'origine** : The Goblins au nord-ouest, The Changelings au sud-ouest, The Unburied au nord-est, The Wretches au sud-est, et The Knaves au centre, sur une île du fleuve. Chaque Bannière y a son camp de base.
- **Le fleuve** descend du nord au sud et se sépare en deux bras autour de l'île de Knave's Hollow. Chaque bras a 2 ponts, soit 4 ponts en tout, qui deviennent des points stratégiques naturels. L'île n'est accessible que par ces ponts.
- **Un cartouche orné** dans un coin porte le nom de la saison ; une rose des vents décore le coin opposé.

### Ce que montre chaque case

| Situation | Rendu |
| --- | --- |
| Case neutre | Parchemin nu |
| Case tenue par une Bannière | Style carte ancienne coloriée à la main : frontière lissée en pointillé fin (1,5 px, version foncée de la couleur), bande d'aquarelle d'environ 12 px le long de l'intérieur qui s'estompe vers le centre, pas de trait le long des côtes, jamais sur l'eau ; petit écu sur les grandes zones, simple fanion pour les zones de moins de 3 cases |
| Force de la garnison | Petits pions à l'encre sépia (1 à 3 selon la force), visibles seulement en zoom fort et seulement sur les cases occupées ; chiffre exact au survol et dans le panneau de la case |
| Mes cases | Contour doré |
| Case disputée (écart de moins de 10 % entre les deux premières Bannières) | Petites épées croisées à l'encre sépia, visibles à partir du zoom moyen (Art ; en War, voir les batailles) |
| Case bonus | Une tour de guet dessinée |
| Soldats récemment déplacés (cooldown) | Pions à l'encre brillante, « encore humide », qui sèche en 1 h |

Les détails s'affichent selon le zoom : en vue d'ensemble, seulement les frontières et les écus ; en zoom moyen, les épées des cases disputées ; en zoom fort, les pions. La carte reste lisible à tous les niveaux. L'encre humide montre le cooldown sans compte à rebours.

### Palette

| Rôle | Couleur | Hex |
| --- | --- | --- |
| Fond du site | Charbon | #141210 |
| Carte, panneaux clairs | Parchemin | #E6D8B8 |
| Ombres du parchemin | Parchemin brûlé | #C9B48A |
| Traits de la carte, texte gravé | Encre sépia | #2A1F14 |
| Filets, ornements, mes cases | Or | #C9A24B |
| Alertes, cases disputées | Rouge sang | #8E1B1B |
| The Goblins | Bleu | #2B5FA8 |
| The Changelings | Vert | #2E7D4F |
| The Knaves | Or | #C9A227 |
| The Unburied | Violet | #6B3FA0 |
| The Wretches | Rouge | #B3261E |

Les couleurs des Bannières ont une seule source, `src/lib/factions.ts` (champ `color`), utilisée partout : carte, rangée des bannières, tooltip, drapeaux, accent du site. Ne jamais recopier ces hex ailleurs.

La carte a deux styles, au choix du joueur (bouton « ART / WAR » en haut à droite dans le cadre, choix gardé dans le navigateur ; War par défaut si un wallet est connecté, Art sinon) :

- **Art** : la carte ancienne coloriée à la main. Les couleurs s'appliquent en bandes d'aquarelle le long des frontières (opacité max 0,45, jamais de remplissage plein) avec le mode de fusion `multiply`, frontières en pointillé, écus et fanions (tableau ci-dessus).
- **War** : la carte lisible pendant la guerre. L'illustration est atténuée (≈ `sepia(0.5) saturate(0.4) brightness(0.9)`), mais jamais par un filtre en direct : c'est une seconde copie de l'image, déjà tonée (`scripts/gen-war-images.mjs` → `public/map/world-war@1x/2x.webp`, `tiles-war/4x/`). Chaque territoire est rempli de la couleur de sa Bannière à 25 %. Il a une bordure pleine de 3 px de la même couleur, et par-dessus un motif de hachures fines et claires propre à la Bannière : Wretches verticales, Changelings horizontales, Goblins diagonales, Unburied pointillés, Knaves croisillons (champ `hatch` de `factions.ts`). Un seul drapeau par Bannière, sur sa forteresse (le camp de base), de taille proportionnelle à ses soldats sur la carte ; pas d'écus ni de fanions. Case disputée : elle garde la couleur de son propriétaire, avec un fin liseré intérieur à la couleur de l'attaquant (la Bannière la plus forte qui ne la tient pas), sans icône ni triangle. Mes cases : un fin contour doré vif sur un filet sombre, pour ne pas le confondre avec l'ocre des Knaves. Conquête : flash blanc, puis la nouvelle couleur remplit la case depuis le centre, avec un bord qui brûle (0,8 s).
  - **Bascule Art / War** : les couches des deux styles sont gardées en cache. Le style qui n'est pas affiché est mis à jour quand le navigateur est libre. La bascule ne recalcule aucune géométrie : elle change le calque affiché, et l'ancienne image s'efface en fondu d'opacité (300 ms). Le calque des batailles passe en fondu par sa seule classe (`data-war`).
  - **Batailles** (`src/lib/map/battles.ts`, affichage seulement, le score ne les lit jamais) : les cases disputées qui se touchent et opposent les deux mêmes Bannières forment une bataille. Seules les 3 plus intenses (soldats engagés × serré × taille) sont montrées. Chacune a une ligne de front : un trait de 2 px peu ondulé, en SVG, à travers ses cases, perpendiculaire à l'axe entre les deux Bannières. Sa lueur orange est discrète et fixe ; seule son opacité respire. Des braises montent du front. Sur le front, un petit sceau rond aux épées croisées, avec une mini-barre bicolore de 40 px dessous. Aucun texte permanent sur la carte : au survol (ou au focus clavier), une infobulle donne le nom (« The Siege of … » près du camp de base d'une Bannière, sinon « The Battle of … » d'après le lieu le plus proche) et les % des deux camps.
  - **Panneau de bataille** : un clic sur le sceau ouvre le panneau (à droite, ou en feuille sur mobile). On y voit les deux bannières, les soldats de chaque camp sur ces cases, leur variation sur l'heure, les 3 plus gros holders de chaque camp (`GET /api/battle?cells=`, wallets abrégés) et une zone « Chronicle » réservée.
  - **Flèches d'avancée** : pour chaque Bannière qui a pris des cases dans la dernière heure, une flèche courbe en pointillé, fixe, à sa couleur. Elle va de ses terres voisines vers le groupe de cases prises qu'elle tient encore.
  - **Replay the knell** : un bouton à côté d'ART / WAR, présent dès qu'il y a eu des prises dans l'heure. Il rejoue en 5 s les changements de l'heure : les cases changent de couleur une à une, avec flash et brûlure, au son du glas.
  - **Événements** : The Plague, The Tithe, etc. sont une petite icône ronde (crâne, ×3) posée sur leur zone. Elle est dans le coin de la zone le plus éloigné des fronts, sans trait. Le nom et le compte à rebours s'affichent au survol.
  - **Performance** : aucun filtre animé (ni flou, ni lueur, ni ombre animés). Les braises sont dessinées dans le seul canvas d'ambiance : 30 au plus en tout, 15 à 30 images par seconde. Toutes les animations s'arrêtent quand l'onglet est caché ou que la carte sort de l'écran (`data-paused`, IntersectionObserver), et avec `prefers-reduced-motion`.
  - **Légende** (en bas à gauche) : Your cells, Contested · attacker's edge, Front line, Battle · tap for details, Advance · last hour.

Dans les deux styles, les hachures servent de second repère à la couleur.

### Typographies

Deux familles seulement, pour que tout le site se lise comme un même manuscrit enluminé :

- **Cinzel** (Google Fonts) : titres, libellés, noms de Bannières, devises, en capitales.
- **EB Garamond** : tout le reste (textes, boutons, onglets, panneaux, noms de lieux, chiffres). Les chiffres sont elzéviriens et de largeur fixe (`font-variant-numeric: tabular-nums oldstyle-nums`), pour rester alignés en colonnes. Pas de police à chasse fixe ni de sans-serif. Seules exceptions : les titres des planches de `/join` sont en **IM Fell English SC**, rouge #8f2418, et les titres de la Chapelle (`/tithe`), dorés.

### Animations

- **Déploiement** : de petits pions de soldats se dessinent à la plume sur la case (environ 400 ms), puis le lavis se diffuse depuis le centre, comme de l'encre qui boit le papier.
- **Retrait ou vente** : les soldats sont barrés d'un trait de plume et le lavis pâlit.
- **Conquête** : l'ancienne couleur se consume par les bords, puis la nouvelle se diffuse.
- **Fin de saison** : le glas sonne, la carte se roule et reçoit un sceau de cire de la couleur gagnante, puis rejoint les Chroniques.
- **Curseur** : une plume sur la carte, le curseur normal dans l'interface.
- **Changement de section** : la page se tourne (400 ms) ; avec `prefers-reduced-motion`, un fondu. Si la page suivante n'est pas prête en ~0,5 s, la feuille se tourne sur une page d'attente (« Turning the page… ») que la vraie page remplace dès qu'elle arrive.
- **Tuto de la guerre** : « How the war works », quatre pages courtes sur la carte (lever son armée, jurer une Bannière, prendre la terre, tenir et marquer). Il s'ouvre seul à la première visite de la carte, puis depuis le lien du panneau.
- **Accroche** : en haut de l'accueil, une ligne lisible sans défiler : « Hold $WERGILD. Every 1,000 tokens is a soldier. Choose a Banner. Conquer the map. » Bouton « Watch the prologue » (la vidéo `public/video/prologue.mp4`, chargée seulement au clic).
- **Nouvelles de guerre** : au-dessus de la carte, une rangée discrète, sans bandeau (ni filet ni fond), avec les filtres à gauche et le bouton de capture à droite. Une fois la guerre commencée, une ligne en direct s'affiche au centre, uniquement avec les vraies données : force effective déployée, dernière bataille (`cells.captured_at`, une case prise à une Bannière), la Bannière qui tient le plus de terres. Avant le lancement ou sans données : rien (l'en-tête dit déjà « The war opens soon »).

Rendu technique : la bibliothèque **rough.js** donne le trait « fait main » aux formes et aux hachures. Elle est seedée par l'identifiant de chaque case pour que le dessin reste identique d'un chargement à l'autre.

### Ornements

Les ornements d'enluminure (or, vert sombre, roses, lunes) sont dans `public/ornaments/`. Les 4 coins (`corner_*.png`) encadrent la carte et sont reliés par un filet doré fin en CSS, sans étirer les images. `border_horizontal.png` décore le haut du panneau « My Army », et `divider_wings.png` sert de séparateur entre les sections. Les ornements restent discrets : la carte et les infos de jeu passent avant.

### Son

Roulement de tambour à la conquête, cor de chasse au début d'un événement, et le glas à la fin de chaque saison.

**Musique d'ambiance** (`public/audio/ambient.mp3`, en boucle sans coupure, volume ~0,25) : elle démarre au premier clic ou à la première touche du visiteur sur le site, jamais avant (règles des navigateurs). Fondu d'entrée de 4 s, fondus à la sortie. Elle se tait pendant la vidéo du prologue et quand l'onglet est caché. Elle continue d'une page à l'autre. Un seul bouton de son, en bas à droite de chaque page, coupe la musique et les sons de la carte ci-dessus ; le choix est mémorisé.

### Ton et vocabulaire

Le ton est celui d'un crieur de place médiéval : court, solennel, avec une pointe d'humour. Tout le site est en anglais : seuls les noms EN s'affichent, les noms FR servent de traduction de travail.

| Concept du jeu | Nom FR | Nom EN |
| --- | --- | --- |
| Faction | Bannière | Banner |
| Zone ×3 du jour | Le Tribut | The Tithe |
| Zone remise à neutre | La Peste | The Plague |
| Cooldowns levés pendant 1 h | La Ruée | The Rush |
| Fin de saison | Le Glas | The Knell |
| Archives | Les Chroniques | The Chronicles |
| Profil joueur | Mon Écu | My Shield |
| Score individuel | Renommée | Renown |

L'onboarding tient en 3 parchemins illustrés : 1) Achète du $WERGILD pour lever ton armée. 2) Prête serment à une Bannière. 3) Conquiers la carte.

## Règles du jeu exactes

Toutes les règles sont calculées côté serveur et sont déterministes : aucun hasard n'intervient dans le jeu. Les valeurs entre crochets sont des paramètres de config.

### 1. Soldats

Un joueur possède 1 soldat par tranche de \[1 000\] $WERGILD détenus dans son wallet. Avec une supply de 1 milliard (standard pump.fun), le maximum théorique est donc de 1 million de soldats. La conversion est linéaire et la force dégressive (règle 2) s'applique au total de chaque Bannière sur chaque case, jamais à un wallet : découper ses tokens sur plusieurs wallets n'apporte aucun avantage. Vérification avec 1 milliard de tokens : 0,001 soldat par token fonctionne. La bonding curve puis le pool de liquidité détiennent une grosse part de la supply et ne jouent pas, donc il y aura plutôt 300 000 à 700 000 soldats en jeu, soit quelques centaines par case en moyenne. À 100 000 $ de market cap, un soldat vaut environ 0,10 $ et un achat de 20 $ lève 200 soldats. Un wallet de moins de 1 000 tokens a 0 soldat, ce qui reste négligeable.

### 2. Ancienneté et bonus vétéran

Chaque soldat a une force qui dépend de l'ancienneté du wallet :

```latex
\text{force} = \text{soldats} \times \left(1 + \frac{\min(\text{ancienneté en jours},\ 30)}{30}\right)
```

Un soldat vaut donc ×1 à l'achat et ×2 après 30 jours de détention. L'ancienneté est une moyenne pondérée qui se calcule à chaque changement de solde :

- **Achat** : nouvelle ancienneté = ancienne ancienneté × ancien solde / nouveau solde. Les tokens fraîchement achetés diluent l'ancienneté.
- **Vente** : l'ancienneté ne change pas, mais les soldats vendus disparaissent (règle 6).
- **Transfert vers un autre wallet** : le wallet qui reçoit est traité comme un acheteur. Déplacer ses tokens fait donc perdre le bonus vétéran.
- **Début de saison** : l'ancienneté de tous les joueurs repart de zéro (`begin_season()`) ; elle ne se reporte pas d'une saison à l'autre.

La force d'un joueur reste linéaire : F = soldats × multiplicateur vétéran, arrondi à l'entier inférieur. C'est elle qui compte pour la réserve, le déploiement, le plafond par case et le plafond de faction.

**Force dégressive, par Bannière et par case.** Sur chaque case, on additionne la force de tous les membres d'une Bannière ; ce total T compte pour T si T ≤ \[10 000\], sinon `2 × √(seuil × T) − seuil`, arrondi à l'entier inférieur. La formule est continue au seuil et ne donne jamais plus que T. Exemple : 100 000 → 53 245 ; 1 000 000 → 190 000. Dix wallets à 10 000 sur une case pèsent donc exactement comme un total de 100 000 : diviser ses tokens ne rapporte rien. C'est cette force qui décide du propriétaire de la case et du score. Une seule fonction, en Postgres (`effective_force`, appliquée par la vue `cell_strength`) et en TypeScript (`effectiveForce`, via `bannerStrength`), qui donnent le même résultat.

### 3. Factions

- Il y a \[5\] factions, les Bannières (voir Direction artistique).
- À la première connexion, le joueur choisit sa faction. Il peut en changer \[1\] fois par saison ; dans ce cas, tous ses soldats repassent en réserve.
- Une faction ne peut pas dépasser \[35\] % de la force totale de tous les joueurs inscrits, réserve comprise. Au-delà, elle est fermée aux nouveaux arrivants jusqu'à repasser sous ce seuil. Cela évite qu'un seul clan écrase la saison. Ce plafond ne s'active que si la force totale des joueurs inscrits atteint \[500 000\] (`FACTION_CAP_MIN_FORCE`) : avec peu de joueurs, toutes les Bannières restent ouvertes.

### 4. Déploiement

- Le joueur répartit sa force entre des cases. Ce qui n'est pas déployé reste en réserve.
- On peut déployer sur une case neutre ou ennemie seulement si elle touche (par un côté) une case tenue par sa faction. Chaque Bannière a une **Capitale** (le camp de base) de 2 × 2 cases dans sa terre d'origine. Elle est imprenable : les autres factions ne peuvent pas y déployer, elle appartient toujours à sa Bannière et ne rapporte aucun point. Ses membres peuvent toujours s'y déployer et en partir : une faction balayée de la carte garde ainsi un point de départ pour revenir.
- **Forage** : tous les joueurs, quel que soit leur rang, peuvent prendre une case vide en bordure du territoire de leur Bannière. Le bonus est réservé aux Serfs (1 à \[9\] soldats, soit 1 000 à 9 999 tokens) : quand un Serf prend une case **vide** (sans propriétaire), la case garde le nom de son Serf (`cells.forager_wallet`) jusqu'à ce qu'elle change de mains. Chaque case ainsi fourragée, où le Serf est encore présent et que sa Bannière tient à l'heure pleine, lui rapporte \[1\] Renown personnelle (`player_scores.forage_renown`, comptée aussi dans sa Renown), affichée sous son Champion.
- Un joueur peut placer au plus \[20 000\] de force sur une même case. Une baleine doit donc s'étaler, et une armée étalée est plus facile à attaquer.
- Des soldats déployés ou déplacés sont bloqués \[1 h\] sur leur case (« encre humide ») avant de pouvoir être retirés.

### 5. Contrôle d'une case et combats

Une case appartient à la faction qui y a la plus grande force totale, en additionnant tous ses membres. En cas d'égalité, la faction qui tenait déjà la case la garde. Attaquer revient simplement à déployer plus de force que le défenseur sur une case adjacente. La résolution est immédiate.

Les soldats d'une faction perdante ne meurent pas. Ils restent sur la case et peuvent la reprendre avec des renforts. Une case peut donc avoir plusieurs factions présentes, mais une seule propriétaire.

### 6. Vente et baisse de solde

Quand le solde d'un joueur baisse sous ce qu'il a déployé, le serveur retire des soldats sur toutes ses cases, au prorata. Il commence par la réserve, puis enlève la même proportion partout. C'est l'animation de rature.

### 7. Score

- À chaque heure pleine UTC, chaque faction gagne 1 point par case tenue. Une case bonus (tour de guet) vaut \[3\] points.
- **Pondération par le temps** : une case ne rapporte ses points qu'au prorata du temps de détention dans l'heure. Une Bannière qui la tient 10 minutes en marque 10/60. Chaque changement de propriétaire est noté (`cell_holds`) ; l'heure est découpée à chaque changement, et chaque tranche revient à la Bannière qui tenait la case.
- Pour empêcher d'acheter juste avant le calcul et de revendre juste après, la **dernière tranche** de l'heure (jusqu'à l'heure pleine) revient au propriétaire recalculé à partir de la force **minimale** observée pour chaque joueur pendant cette heure, et non à celui de la carte en direct. Un achat à :59 ne rapporte donc rien.
- Les points d'une Bannière sont gardés avec 2 décimales (`score_ticks.points`) et affichés arrondis.
- **Bonus d'outsider** : la Bannière dernière au total des points de la saison avant ce tick marque ×\[1,5\] (`OUTSIDER_MULTIPLIER`). Si plusieurs sont à égalité à la dernière place, toutes en profitent ; si toutes sont à égalité, personne. Le bonus porte sur les points de Bannière, pas sur la Renown.
- Score individuel (« Renown ») : les points (pondérés par le temps) d'une case sont partagés entre les membres de la faction propriétaire au prorata de leur force sur cette case, plus la Renown du Forage (règle 4).
- Le calcul existe deux fois et doit rester identique : `score_tick()` en Postgres et `scoreHour()` en TypeScript (`src/lib/game/score.ts`, testé par `tests/season.test.ts`).

### 8. Saisons

- La Saison I ne commence pas avant le lancement du token. Sa date est dans un seul champ de config, `SEASON_ONE_STARTS_AT` (`config/game.ts`, vide jusqu'au lancement) ; tant qu'il est vide, le site affiche la Saison 0 (« Demo season ») et le compte à rebours dit « Season I begins at launch » ; une fois rempli et l'heure venue, la Saison I s'affiche. La Saison 0 n'ouvre jamais la Saison I d'elle-même : on la planifie dans `/admin`, dont le formulaire est prérempli avec cette date.
- Une saison dure \[14\] jours et commence le lundi à 17:00 UTC (18:00 à Paris en hiver, 19:00 en été). Toutes les heures du jeu sont stockées et calculées en UTC, puis affichées dans le fuseau du joueur.
- Le vainqueur est la faction qui a le plus de points **cumulés** sur toute la saison. Il ne suffit pas d'être premier à la dernière heure.
- Au glas, la carte est archivée dans les Chroniques, la carte est remise à zéro et tous les soldats retournent en réserve. L'ancienneté repart de zéro au début de la saison suivante.
- La Bannière gagnante est brodée au Hall of Fame et donne son nom à la carte de la saison suivante. Le top 10 individuel reçoit un badge permanent sur son profil.

### 9. Événements

Les événements sont programmés par l'admin et annoncés au moins \[6 h\] à l'avance sur la carte, ce qui laisse aux factions le temps de s'organiser.

| Événement | Effet | Fréquence |
| --- | --- | --- |
| Le Tribut | Une zone de 3 × 3 cases rapporte ×3 points pendant 24 h | 1 par jour |
| La Peste | Une zone de 4 × 4 cases est remise à neutre ; les soldats qui y étaient retournent en réserve | 1 par saison |
| La Ruée | Les cooldowns sont levés pendant 1 h | 1 par semaine |
| Le Blitz du week-end | Une zone de \[6\] × \[6\] cases (`BLITZ_SIZE`), du vendredi 17:00 au dimanche 17:00 UTC (`BLITZ_HOURS` = 48) : la Renown gagnée sur ses cases (sans prime ni Forage) a son propre classement (`blitz_scores`, sur `/ranking`) ; à sa dernière heure, les \[3\] premiers (`BLITZ_PODIUM`, jamais un compte exclu) reçoivent un badge permanent (`blitz_badges`, affiché sur `/me`) et le Moine les nomme | 1 par semaine, commence un vendredi à 17:00 UTC et finit dans la saison |

### 10. Comptes exclus

Le pool de liquidité, la bonding curve pump.fun, le wallet du développeur, les wallets du bundle de lancement et les adresses d'exchanges connues ne peuvent pas jouer. Ils sont listés dans `EXCLUDED_WALLETS` (`config/game.ts`, « excludedWallets », rempli au lancement) : ces wallets n'ont ni soldats, ni Champion, ne deviennent jamais King et n'apparaissent dans aucun classement (ranking, page de Bannière, Chroniques, badges, Chronique du Moine). À chaque lecture de solde, un wallet de la liste est exclu en base (`is_excluded`). Le wallet du développeur et toute la liste sont publiés sur la page des règles (règle 10).

### 11. La Chronique du Moine

À chaque heure pleine, `score_tick()` enregistre les faits réels de l'heure dans `monk_chronicle` (cases prises par Bannière, batailles gagnant/perdant, points, bannière outsider, meilleur joueur de l'heure, Kings et nouveaux Kings, Bannière en tête). `monkLine()` (`src/lib/game/monk.ts`) en tire une ligne d'anglais médiéval stylisé, déterministe : aucun chiffre n'est inventé, les adresses sont tronquées (7xQ…f2). Les 20 dernières lignes sont sur `/chronicle` (parchemin enluminé), les 3 dernières dans un encadré sous la carte. `postMonkLine()` peut poster chaque ligne sur X ; il est désactivé (`MONK_X_ENABLED = false`) jusqu'à la création du compte du moine, puis appelé par la tâche des 10 minutes avec `MONK_X_BEARER_TOKEN`.

### 12. Terrain, pouvoirs et Bannières scellées

Trois réglages par saison (`seasons.terrain`, `seasons.powers`, `seasons.open_factions`), choisis dans `/admin` à la création de la saison. Désactivés, le jeu est celui des règles 1 à 11. Ils sont calculés deux fois, à l'identique : `banner_strength`, `cell_points_for`, `season_leader` et `score_tick()` en Postgres ; `cellStrength`, `cellPointsFor`, `seasonLeader` et `scoreHour()` en TypeScript (`tests/powers.test.ts` et `supabase/tests/powers_rules.sql` jouent la même heure).

**Terrain** (`seasons.terrain`). 19 cases marquées d'une icône (`TERRAIN_CELLS`, `src/lib/map/mask.ts`, recopiées dans `cells.terrain`) :

| Terrain | Cases | Effet |
| --- | --- | --- |
| Mine | 5 | rapporte ×\[2\] points (`MINE_MULTIPLIER`) |
| Forteresse | 6 | la force de la Bannière qui la tient compte ×\[1,5\] (`FORTRESS_DEFENSE`), après la règle 2 |
| Marais | 5 | les soldats qui y sont déployés restent bloqués ×\[2\] plus longtemps (`MARSH_COOLDOWN_FACTOR`), sauf pendant la Ruée |
| Ruines | 3 | la Bannière qui tient les trois double les points de ses tours de guet (`RUINS_TOWER_MULTIPLIER`) |

**Forteresses nommées** (avec `seasons.terrain`). Chaque tick ajoute, par joueur, la Renown gagnée sur chaque forteresse (`fortress_renown`, serveur seulement). Au glas, pour chaque forteresse, le joueur qui y a gagné le plus de Renown (plus petit wallet en cas d'égalité, jamais un compte exclu : `fortress_namers()`) peut proposer son nom depuis `/me` (`POST /api/fortress-name`, `propose_fortress_name()`), jusqu'à ce qu'il soit approuvé : 3 à 24 caractères, lettres, espaces, apostrophes et tirets, passés au filtre de mots (`src/lib/game/names.ts`, `tests/names.test.ts`). L'admin approuve ou refuse dans `/admin` (`admin_decide_fortress_name()`). Seuls les noms approuvés sont publics (`fortress_names`) ; une forteresse porte le dernier nom approuvé d'une saison antérieure, affiché dans le panneau de case. Les droits portent sur la dernière saison terminée.

**Pouvoirs des Bannières** (`seasons.powers`). Un pouvoir par Bannière, écrit sur sa plaque dans `/join` :

- **Goblins, « Gold Fever »** : leurs mines rapportent ×\[3\] au lieu de ×2 (`GOBLIN_MINE_MULTIPLIER`).
- **Changelings, « The Veil »** : leurs pions restent visibles, mais leur force est arrondie à un chiffre significatif pour les autres (« ≈600 ») sur la carte, le panneau de case et les batailles ; leur variation horaire est masquée.
- **Knaves, « The Raid »** : une case qu'ils prennent dans l'heure leur rapporte l'heure entière.
- **Unburied, « Back from the Grave »** : les tokens frais diluent leur ancienneté deux fois moins (`UNBURIED_DILUTION`) : nouvelle ancienneté = ancienneté × (ancien + (nouveau − ancien) × 0,5) / nouveau.
- **Wretches, « The Uprising »** : leur force compte ×\[1,25\] (`UPRISING_MULTIPLIER`) sur toute case où la Bannière en tête de la saison est présente. La Bannière en tête est celle qui a strictement le plus de points avant l'heure ; aucune en cas d'égalité.

**Prime sur les Kings** (avec `seasons.powers`). À chaque tick, `score_tick()` affiche pour chaque King d'une Bannière ouverte la case (hors Capitale) où il a le plus de force déployée (plus petit id en cas d'égalité) ; la liste est enregistrée dans les faits du Moine (`bounties`). Pendant l'heure suivante, si cette case, tenue par la Bannière du King au début de l'heure, est tenue par une autre Bannière à l'heure pleine, ses membres présents se partagent \[50\] Renown (`KING_BOUNTY_RENOWN`) au prorata de leur force ; c'est de la Renown, pas des points de Bannière. Le Moine l'annonce (`bounty_claims`) et la carte marque les primes en cours d'un sceau ♛ (mode War) et d'une ligne dans le panneau de case.

**Cor de guerre** (avec `seasons.powers`). Le King d'une Bannière (son plus gros détenteur, comme pour le Moine) sonne le cor sur une case qui n'est pas une Capitale (`POST /api/horn`, `blow_war_horn()`), au plus une fois toutes les \[6\] h par Bannière (`HORN_COOLDOWN_HOURS`). Le nombre de membres qui doivent répondre est fixé à ce moment : \[5\] (`HORN_RALLY_MIN`), ou \[20\] % des membres actifs (ceux qui ont des soldats sur la carte) s'ils sont moins nombreux, jamais moins de 2. Un membre répond en déployant ou en déplaçant des soldats sur la case dans les \[60\] min (`HORN_RALLY_MINUTES`), une fois par membre, le King non compté (`game_action` → `answer_war_horns()`, table `war_horn_rallies`). Le cor répondu double les points de la case (`HORN_MULTIPLIER`) pour sa Bannière, quand elle la tient, pendant les \[6\] heures pleines suivantes (`HORN_HOURS`, `war_horns.doubles_from` / `doubles_until`), Renown comprise. Le cor est public : un sceau sur la carte (mode War) et une ligne dans le panneau de case ; le Moine annonce les cors répondus (`horns`).

Les multiplicateurs de force s'appliquent dans l'ordre règle 2, forteresse, soulèvement, chacun arrondi à l'entier inférieur. La vue `cell_strength` les applique, donc la carte en direct et le score lisent la même force.

**Bannières scellées** (`seasons.open_factions`, null = les cinq). Au lancement, trois Bannières sont ouvertes (`LAUNCH_BANNERS` : Wretches, Goblins, Knaves). La 4ᵉ (Unburied) ouvre à \[150\] joueurs inscrits, la 5ᵉ (Changelings) à \[300\] (`BANNER_UNLOCKS`), seulement entre deux saisons : `/admin` compte les joueurs inscrits (Bannière choisie, solde > 0, non exclus) à la création de la saison. Une Bannière scellée ne peut ni recevoir de membres ni jouer (`banner_sealed`) ; ses anciens membres la quittent sans consommer leur changement. Le bonus d'outsider se calcule entre Bannières ouvertes.

## Pages et écrans

Le site compte 7 pages publiques et 1 page admin. La carte est le cœur du produit : toutes les autres pages y renvoient.

| Page | URL | Contenu | Connexion wallet |
| --- | --- | --- | --- |
| Accueil | `/` | Grimoire fermé « $WERGILD — Season N » qui s'ouvre au clic sur un aperçu en direct de la carte. Onboarding en 3 parchemins, compte à rebours de fin de saison, bouton « Buy $WERGILD » (lien pump.fun ou Jupiter) et bouton « Play » | Non |
| Carte | `/map` | Carte plein écran, zoom et déplacement, panneau latéral (voir ci-dessous) | Pour jouer ; spectateur sinon |
| Choix de faction | `/join` | Les 5 Bannières suspendues côte à côte, avec pour chacun la force, le nombre de membres et un statut « fermé » si la faction dépasse 35 % | Oui |
| Faction | `/banner/[name]` | Territoire, membres, top contributeurs, historique des points de la saison, lien vers le Telegram de la faction | Non |
| Classement | `/ranking` | Factions (points de la saison) et joueurs (Renown), affichés en bannières qui descendent plus ou moins bas selon les points | Non |
| Mon Écu | `/me` | Soldats, force, ancienneté, bonus vétéran, cases tenues, Renown, badges | Oui |
| Chroniques | `/archive` | Les pages des saisons passées en lecture seule, avec la faction gagnante et le top 10. La Saison 0 est étiquetée « Demo season » ; les wallets `DEMO…` et exclus n'apparaissent ni dans les tops ni au Hall of Fame, qui classe les Bannières par nombre de victoires (la dernière gagnante d'abord à égalité) | Non |
| Chronique du Moine | `/chronicle` | Les 20 dernières lignes du Moine, une par glas, sur un parchemin enluminé | Non |
| Règles | `/rules` | Les règles en une page illustrée, le wallet du développeur et la liste des wallets exclus, l'avertissement sur les risques | Non |
| La Dîme (la Chapelle) | `/tithe` | Où vont les frais créateur : 10 % à la mairie de Saint-Martin-de-Queyrières pour la chapelle en ruine de Sachas (Hautes-Alpes), 90 % rachetés et brûlés, chaque dimanche, on-chain (voir « La Dîme » ci-dessous) | Non |
| Admin | `/admin` | Création des saisons, programmation des événements, réglage des paramètres, liste des comptes exclus | Wallet admin uniquement |

### L'écran carte en détail

- **En haut** : nom de la saison et temps restant, puis la rangée des 5 bannières, qui est le classement : triées par points, le rang (I à V) au-dessus de chacune, « pts · +x/h » sous son nom, et le lien « Full ranking → ». Rangée basse (116 px) ; sur mobile, elle défile de côté.
- **La carte prend toute sa colonne** : c'est le jeu, elle passe avant tout. Le cadre garde ses proportions et s'élargit jusqu'au bord de sa colonne ; sa hauteur ne dépasse jamais celle de la fenêtre (moins une petite marge), pour que tout le cadre tienne à l'écran une fois atteint. Sur une fenêtre basse, les rangées du haut défilent ; sur un écran 1440 × 900, tout le cadre reste visible sans défiler.
- **La saison affichée** a une seule source, `src/lib/season.ts` (date `SEASON_ONE_STARTS_AT` de la config) : avant le lancement, l'en-tête, le bandeau de guerre, la Chronique, le cartouche et le classement montrent « Season 0 · The Proving Grounds », la guerre n'a pas commencé et la Chronique n'a pas de ligne « Season I began ».
- **À droite (ordinateur)** : une page de manuscrit de 340 px dans le cadre enluminé `public/ornaments/panel_frame.webp` (bordure CSS en 9 parties : les bêtes et les arches des coins ne s'étirent jamais, seules les vignes des côtés suivent la hauteur ; bordure fine, 70/30/74/30 px, 46/20/48/20 px sur mobile ; le parchemin passe sous le cadre jusqu'à ~45 % de sa largeur, sans vide sombre entre eux ; le contenu défile à l'intérieur, barre de défilement fine sépia, le cadre reste fixe), du même papier que le War Council, jamais plus haute que la carte (son haut et son pied alignés sur le cadre ; ce qui dépasse défile à l'intérieur). En haut de « My Army », le **Champion** (`Champion.tsx`, affichage seulement) : un personnage selon le rang du wallet, d'après son solde de $WERGILD. Les rangs sont Serf (1 000 – 9 999), Levy (10 000 – 99 999), Man-at-arms (100 000 – 999 999), Knight (1 M – 9,9 M) et Lord (10 M et plus). Le King est le plus gros holder de chaque Bannière, un seul par Bannière (`/api/me`, champ `king`, wallets exclus mis à part). Chaque rang a son image peinte (`public/champions/1-serf.webp` … `6-king.webp`), dans un cadre de 220 px de haut, en `object-fit: contain`, ancrée en bas (les pieds alignés). Derrière, une arche à la couleur de la Bannière (variable CSS `--banner`) à 25 % d'opacité. Si une image manque, le dessin provisoire (`ChampionFigures.tsx`) la remplace. Sous le personnage, le nom du rang, puis « X tokens to [rang suivant] », puis la Renown de la saison (« · Y from Forage » s'il y en a) et, pour un Serf, « A Serf earns Renown for each empty field foraged and held ». Un wallet exclu n'a pas de Champion. Les animations n'utilisent que transform et opacity :
  - au repos, une respiration (scaleY 1 → 1,015 depuis le bas, 4 s) ;
  - au survol, le personnage monte de 4 px et penche de −1° (250 ms), et une ombre dorée apparaît sous ses pieds ;
  - pour Knight, Lord et King, un reflet doré diagonal traverse le personnage toutes les 6 s, découpé par un masque de la même image ;
  - à une montée de rang, un flash doré et le nouveau personnage qui arrive (translateY 10 px → 0, opacité 0 → 1, 500 ms ; le dernier rang vu est gardé dans le navigateur).

  Tout s'arrête hors écran ou onglet caché, et rien ne bouge avec `prefers-reduced-motion`. Images en lazy ; seuls le rang actuel et le suivant sont préchargés. Les lignes du registre en dessous sont un cran plus petites. Pas de cartes à coins arrondis : les chiffres sont des lignes de registre (libellé en petites capitales à gauche, valeur à droite, filets sépia). Sous 1280 px, elle passe sous la carte ; sur mobile aussi, et la case choisie s'ouvre dans une feuille en bas de l'écran.
- **Clic sur une case** : propriétaire, force de chaque faction présente, mes soldats sur la case, et les ordres « Deploy », « Withdraw » (et « Move ») en mots soulignés à l'encre, l'actif marqué d'un petit point de cire rouge, avec un curseur de quantité. Le bouton d'action est en cire rouge sombre, lettres dorées, coins carrés.
- **Autour de la carte, rien dessus** : les filtres « My cells », « Contested », « Events » sont trois signets de tissu qui pendent du bas du cadre, comme des marque-pages sortant du livre (lie-de-vin #6E1F23, bleu ardoise #2F4558, vert sombre #2E4A34), deux à gauche du cartouche et un à droite : leur haut passe derrière le cadre, ils pendent d'environ 80 px, avec une queue d'aronde et le libellé en capitales dorées à la verticale. Le signet actif descend de 18 px de plus, un peu plus clair ; au survol, 6 px (150 ms). Sur mobile : une rangée de trois signets courts sous la carte. Le bouton de capture est en haut à droite de la rangée des bannières (sur mobile, à côté des signets). Les boutons de zoom sont de petits sceaux dorés ronds dans le cadre, en bas à droite. En plein écran, les filtres passent sur une languette dans le cadre. Le cadre est centré dans sa colonne.
- **Sous la carte** : l'encadré « The Monk's Chronicle » (les 3 dernières lignes, lien vers `/chronicle`), puis le War Council sur toute la largeur (centré, 900 px au plus), sous un ornement. Le bloc « The War » a disparu : la rangée des bannières fait le classement.
- **Fil des événements** sous la carte : les 5 derniers, sur une ligne (« The Goblins took E-8 · 3 min ago ») ; sur mobile, en liste sous les signets.
- **Survol d'une case** (ordinateur) : une ligne, « E-8 · held by The Goblins · 623 vs 410 The Wretches ».
- **Événements sur la carte** : un sceau de cire (rouge pour la Peste, or pour le Tribut) épinglé au-dessus de la zone, avec une étiquette de parchemin (nom et compte à rebours lisible), de taille constante à l'écran.
- **Bouton de capture** : génère une image de la carte avec le logo et le score, prête à partager sur X.

### La Dîme (`/tithe`, « The Tithe »)

Page « chapelle » : fond sombre de pierre (brun-noir, grain léger, vignette chaude), titres en IM Fell English SC (exception admise, chargée par la page seule), texte en EB Garamond 17 px au moins, aucune animation d'écriture. Lien « The Tithe » dans la navigation ; une ligne en pied de **chaque** page (layout racine) : « One tenth to the ruined chapel of Sachas, the rest to the fire — visit the Chapel » ; chapitre « The Tithe » (Rule 11) sur `/rules`, suivi seulement de la règle 12 (terrain, pouvoirs, Bannières scellées).

- **Le mécanisme** : les frais créateur arrivent sur deux wallets publics. Le **Tithe wallet** (10 %) est un wallet dédié : l'argent y reste, puis est remis à la mairie de Saint-Martin-de-Queyrières pour la chapelle en ruine de Sachas, chaque remise étant annoncée avec sa preuve (message au maire) ; le **Fire wallet** (90 %) rachète chaque dimanche du $WERGILD et le brûle. Chaque remise (la transaction qui sort du Tithe wallet) et chaque brûlage est vérifiable (lien Solscan). Les deux adresses s'affichent avec un bouton de copie et un lien Solscan, ou « Address revealed at launch » tant qu'elles sont vides.
- **Les images** : le cierge et le feu sont des enluminures (bougie sur chandelier doré aux roses, feu de bûches sur pierres dans un cadre de feuillages), détourées dans `public/chapel/` : `candle.webp` (allumé), `candle_unlit.webp` (le même, gris, sans flamme), `fire.webp` (le feu, toujours montré en entier).
- **Les Cierges** (autel de gauche) : « X SOL handed over for the chapel of Sachas » (avant toute remise : « Nothing handed over yet: the tenth is kept in the Tithe wallet. »), un cierge allumé par remise (flamme peinte, halo chaud qui respire très lentement), puis toujours au moins 12 cierges éteints, en rangées de 6 ; survol ou toucher d'un cierge allumé : bulle de parchemin (date, montant, « handed over for the chapel of Sachas », « View transaction »). Vide : « No candle has been lit yet. »
- **Le Brasero** (autel de droite) : le feu, toujours entier, grandit et s'avive avec le nombre de brûlages (0 = plus petit et plus sourd, 1–3 petit, 4–11 moyen, 12+ grand) ; il est vivant : les flammes se balancent, une lumière chaude vacille dessus et derrière, et des étincelles s'envolent des bûches et s'éteignent au-dessus (plus nombreuses quand le feu grandit). Avec `prefers-reduced-motion`, l'image reste immobile et sans étincelles ; « X $WERGILD returned to the fire » et la liste des brûlages (date, $WERGILD brûlés, SOL utilisés, transaction). Vide : « The fire has not yet been fed. »
- **Les données** sont remplies à la main, jamais inventées : `src/data/tithes.ts` (`{ date, amountSol, txSignature }`), `src/data/burns.ts` (`{ date, tokensBurned, solUsed, txSignature }`), `src/data/chapel.ts` (`{ titheWallet, fireWallet }`). Les liens Solscan visent le mainnet.
- `prefers-reduced-motion` coupe les flammes animées. La page ne parle jamais de prix ni d'effet sur le prix.
- À ne pas confondre avec l'événement « The Tithe » (zone ×3 du jour), qui garde son nom en jeu.

### Parcours d'un nouveau joueur

1. Il arrive sur l'accueil, voit la carte bouger et lit les 3 parchemins d'onboarding.
2. Il clique sur « Play » et connecte son wallet (Phantom, Solflare ou Backpack), puis signe un message gratuit.
3. S'il n'a pas de $WERGILD, il voit « You have 0 soldiers » et un bouton « Recruit » vers l'achat. Il peut quand même choisir une faction.
4. Il choisit sa faction sur `/join`.
5. Sur la carte, les cases où il peut déployer clignotent doucement. Un premier déploiement guidé conclut l'onboarding.

## Stack technique et architecture

La stack repose sur Next.js, Supabase et Helius : trois services avec une offre gratuite pour démarrer, que Claude Code maîtrise bien. Il n'y a aucun smart contract à écrire. Le jeu lit seulement les soldes on-chain, ce qui évite les failles de contrat et les frais d'audit.

| Brique | Choix | Rôle |
| --- | --- | --- |
| Front + API | Next.js 15 (App Router), TypeScript, Tailwind CSS | Pages, API routes, rendu |
| Rendu de la carte | Canvas 2D + rough.js | Dessin « fait main » de 1 440 cases à 60 images/seconde |
| Base de données | Supabase (Postgres) | Joueurs, cases, déploiements, scores |
| Temps réel | Supabase Realtime | La carte se met à jour sans recharger la page |
| Tâches planifiées | Supabase Cron (pg\_cron) | Score horaire, réconciliation des soldes, événements |
| Données Solana | Helius : webhooks sur les transferts du token + RPC | Savoir en quelques secondes qu'un joueur a acheté ou vendu |
| Connexion wallet | Solana Wallet Adapter + Sign-In With Solana | Prouver qu'on possède le wallet, sans transaction ni frais |
| Hébergement | Vercel (ou Cloudflare Pages via OpenNext) | Mise en ligne en un clic depuis GitHub |

&#91;embedded content: architecture · 5 briques, flux d'un achat\]

Le joueur achète sur Solana, Helius prévient le serveur, le serveur relit le solde et applique les règles, puis Supabase diffuse la nouvelle carte à tout le monde.

### Comment un achat devient des soldats

1. Le joueur achète du $WERGILD sur pump.fun ou sur un DEX.
2. Helius détecte le transfert et appelle le webhook `/api/webhooks/helius`.
3. Le serveur relit le solde exact par RPC, met à jour le joueur (solde, ancienneté, force) et applique la règle de vente si le solde a baissé.
4. Supabase Realtime pousse le changement : la carte et le panneau « My army » se mettent à jour chez tout le monde.
5. En filet de sécurité, une tâche toutes les \[10\] minutes relit les soldes de tous les joueurs actifs, au cas où un webhook aurait été manqué.

Toutes les règles du jeu tournent côté serveur. Le navigateur affiche et envoie des demandes, mais ne décide jamais du résultat.

## Modèle de données et API

La base compte 10 tables. La force par case et par faction n'est pas stockée : une vue SQL la calcule à partir des déploiements, ce qui évite les incohérences.

| Table | Champs principaux | Notes |
| --- | --- | --- |
| `players` | wallet (clé), faction\_id, balance, age\_days, force, reserve, faction\_switches, is\_excluded, created\_at | Une ligne par wallet connecté |
| `factions` | id, name, color, base\_x, base\_y | 5 lignes fixes |
| `seasons` | id, number, starts\_at, ends\_at, status, winner\_faction\_id, terrain, powers, open\_factions | Une seule saison active à la fois ; réglages de la règle 12 |
| `cells` | id, season\_id, x, y, kind (normal, bonus, bridge, blocked), terrain (mine, fortress, marsh, ruins), owner\_faction\_id, contested, forager\_wallet | 1 440 lignes par saison |
| `cell_holds` | cell\_id, season\_id, owner\_faction\_id, prev\_faction\_id, since | Chaque changement de propriétaire (score pondéré par le temps, Chronique) ; serveur seulement |
| `monk_chronicle` | season\_id, hour, facts (jsonb), posted\_at | Les faits de chaque heure, pour la Chronique du Moine ; lecture publique |
| `deployments` | wallet, cell\_id, season\_id, force, locked\_until | Clé unique (wallet, cell\_id) |
| `balance_history` | wallet, balance, observed\_at | Sert au calcul de la force minimale horaire |
| `score_ticks` | season\_id, faction\_id, hour, points (2 décimales) | Une ligne par faction et par heure |
| `player_scores` | season\_id, wallet, renown, forage\_renown | Mis à jour à chaque tick |
| `events` | id, season\_id, type, zone (x, y, w, h), announced\_at, starts\_at, ends\_at | Programmés depuis /admin |
| `auth_nonces` | wallet, nonce, expires\_at | Nonce à usage unique, valable 5 min |
| `blitz_scores` | event\_id, wallet, faction\_id, renown | Renown gagnée dans la zone d'un Blitz ; lecture publique |
| `blitz_badges` | event\_id, wallet, rank (1–3), faction\_id, renown | Podium de chaque Blitz ; lecture publique |
| `fortress_renown` | season\_id, cell\_id, wallet, renown | Renown gagnée sur chaque forteresse ; serveur seulement |
| `fortress_names` | season\_id, x, y, wallet, name, status (proposed, approved, rejected), proposed\_at, decided\_at | Seuls les noms approuvés sont publics |
| `war_horns` | season\_id, faction\_id, wallet, cell\_id, blown\_at, needed, rallied, answered\_at, doubles\_from, doubles\_until | Règle 12 ; lecture publique |
| `war_horn_rallies` | horn\_id, wallet | Qui a répondu au cor ; serveur seulement |

Vue `cell_strength` : pour chaque case, la force de chaque faction, c'est-à-dire `effective_force` de la somme de ses membres (règle 2). Le propriétaire de la case est recalculé dans la même transaction que chaque déploiement ou retrait.

### API

| Méthode | Route | Rôle |
| --- | --- | --- |
| POST | `/api/auth/nonce` | Renvoie un message à signer |
| POST | `/api/auth/verify` | Vérifie la signature et ouvre une session (cookie httpOnly) |
| GET | `/api/me` | Profil, force, réserve, déploiements |
| POST | `/api/faction/join` | Rejoindre ou changer de faction |
| GET | `/api/map` | État complet de la carte de la saison en cours |
| POST | `/api/deploy` | `{ cellId, amount }` : place de la force depuis la réserve |
| POST | `/api/withdraw` | `{ cellId, amount }` : renvoie de la force en réserve si le cooldown est fini |
| POST | `/api/fortress-name` | `{ cellId, name }` : le joueur qui a le plus tenu une forteresse propose son nom (règle 12) |
| POST | `/api/horn` | `{ cellId }` : le King sonne le cor de guerre (règle 12) |
| POST | `/api/move` | `{ fromCellId, toCellId, amount }` : déplacement en une action |
| GET | `/api/ranking` | Classements factions et joueurs |
| GET | `/api/archive/[season]` | Page archivée |
| POST | `/api/webhooks/helius` | Réception des transferts (secret vérifié) |
| POST | `/api/admin/*` | Saisons, événements, paramètres (wallet admin) |

Chaque action de jeu (`deploy`, `withdraw`, `move`) passe par une fonction Postgres unique. Elle verrouille la ligne du joueur, vérifie toutes les règles, écrit et recalcule le propriétaire de la case dans une seule transaction.

### Fichier de config

Tous les paramètres entre crochets des règles vivent dans `config/game.ts` : `TOKENS_PER_SOLDIER`, `VETERAN_MAX_DAYS`, `DIMINISHING_THRESHOLD`, `MAX_FORCE_PER_CELL`, `COOLDOWN_MINUTES`, `FACTION_CAP_PCT`, `SEASON_DAYS`, `BONUS_CELL_POINTS`, `OUTSIDER_MULTIPLIER`, `FACTION_CAP_MIN_FORCE`, `SERF_MAX_SOLDIERS`, `FORAGE_RENOWN`, `SEASON_ONE_STARTS_AT`, `GRID_W`, `GRID_H`, `TOKEN_MINT`, FACTION\_TELEGRAM\_LINKS, `EXCLUDED_WALLETS`, `CHRONICLE_PAGE_LINES`, `CHRONICLE_MAP_LINES`, `MONK_X_ENABLED`, et pour la règle 12 `MINE_MULTIPLIER`, `GOBLIN_MINE_MULTIPLIER`, `FORTRESS_DEFENSE`, `MARSH_COOLDOWN_FACTOR`, `RUINS_TOWER_MULTIPLIER`, `UPRISING_MULTIPLIER`, `UNBURIED_DILUTION`, `LAUNCH_BANNERS`, `BANNER_UNLOCKS`, `KING_BOUNTY_RENOWN`, `HORN_COOLDOWN_HOURS`, `HORN_RALLY_MINUTES`, `HORN_RALLY_MIN`, `HORN_RALLY_PCT`, `HORN_HOURS`, `HORN_MULTIPLIER`, `BLITZ_SIZE`, `BLITZ_HOURS`, `BLITZ_PODIUM`.

## Anti-triche et sécurité

Le risque principal est qu'un même token compte deux fois. Les règles du jeu en bloquent déjà l'essentiel ; ce tableau liste les attaques restantes et leur parade.

| Attaque | Parade |
| --- | --- |
| Déployer avec le wallet A, envoyer les tokens au wallet B, redéployer avec B | Le webhook retire les soldats de A en quelques secondes. Chaque déploiement relit aussi le solde on-chain avant d'écrire. Et B arrive sans ancienneté, donc avec une force divisée par deux au mieux |
| Acheter juste avant le calcul du score, revendre juste après | Le score est pondéré par le temps de détention, et la dernière tranche de l'heure utilise la force minimale de l'heure écoulée |
| Diviser ses tokens sur plusieurs wallets | La force dégressive s'applique au total de la Bannière sur chaque case : aucun gain. Plusieurs wallets peuvent empiler plus de 20 000 sur une même case : c'est accepté, les rendements dégressifs par Bannière suffisent |
| Spammer des déplacements pour harceler une faction | Cooldown de 1 h et limite de \[30\] actions par minute et par wallet |
| Envoyer deux déploiements en même temps pour dépasser sa réserve | Verrou sur la ligne du joueur dans la transaction Postgres |
| Rejouer une signature volée | Nonce à usage unique, expiré au bout de 5 minutes |
| Envoyer de faux webhooks | Secret partagé vérifié, et le solde est toujours relu par RPC : le contenu du webhook n'est jamais cru tel quel |
| Lire ou modifier la base depuis le navigateur | Row Level Security activée sur toutes les tables, lecture publique seulement sur la carte et les classements. Le navigateur n'a aucun droit d'écriture : aucune politique INSERT, UPDATE ou DELETE pour les rôles anon et authenticated. Toutes les écritures passent par l'API serveur, si bien qu'aucune colonne (force, réserve, is\_excluded…) ne peut être modifiée depuis l'extérieur. Il n'y a pas de colonne is\_admin : l'admin est défini par une variable d'environnement côté serveur. La clé « service » de Supabase n'existe que côté serveur |
| Faire jouer le pool de liquidité ou un exchange | Liste d'adresses exclues dans la config |

### Bonnes pratiques à imposer à Claude Code

- Aucune clé secrète dans le code : tout passe par des variables d'environnement (`.env.local` en local, réglages Vercel en ligne). Le fichier `.env.local` est dans `.gitignore`.
- Toute entrée d'API est validée avec la bibliothèque Zod.
- Des tests automatiques couvrent chaque règle du jeu : adjacence, plafond par case, cooldown, vente au prorata, égalité, force minimale horaire.
- Avant le lancement, demande à Claude Code une revue de sécurité complète du projet (prompt fourni à l'étape 9 du plan).

## Plan de build pour Claude Code

Le build se découpe en 9 étapes. Chacune se teste avant de passer à la suivante. Les étapes 1 à 7 n'ont pas besoin du token : elles utilisent un token de test, si bien que le jeu peut être terminé avant le lancement. Lance une nouvelle conversation Claude Code à chaque étape et colle le prompt tel quel.

**Avant de commencer** : installe Node.js 20+, Git et Claude Code. Crée un dossier `wergild-game`, places-y `SPEC.md` et `CLAUDE.md` (section 1), puis crée un compte gratuit sur Supabase, Helius, Vercel et GitHub.

### Étape 1 : squelette et DA de la carte (fausses données)

```text
Lis SPEC.md. Crée un projet Next.js 15 (App Router, TypeScript, Tailwind) avec le fichier config/game.ts décrit dans la spec. Construis uniquement la page /map avec des données factices générées localement : une carte ancienne sur parchemin 48x30 cases dessinée en Canvas 2D avec rough.js (seedé par id de case), les 5 terres d'origine dessinées à la plume (fosses des Goblins, marais brumeux des Changelings, creux des Knaves, tumulus des Unburied, champs brûlés des Wretches), le fleuve nord-sud qui se sépare en deux bras autour de l'île centrale de Knave's Hollow, avec 2 ponts par bras, le cartouche et la rose des vents, le lavis des 5 couleurs de Bannière en multiply à 50 % d'opacité, la densité des hachures selon la force, la bordure pointillée rouge des cases disputées, les tours de guet des cases bonus, l'encre humide. Ajoute les 5 bannières miniatures en haut. Respecte exactement la palette, les typos et le design des bannières de la section Direction artistique. Zoom, déplacement et clic sur une case qui ouvre le panneau latéral. Doit rester fluide sur mobile.
```

### Étape 2 : base de données Supabase

```text
Lis SPEC.md. Crée les migrations Supabase pour les tables, la vue cell_strength et les politiques Row Level Security décrites dans la section Modèle de données. Ajoute un script de seed qui crée les 5 factions, une saison de test et ses 1440 cases (camps de base, cases bonus, 4 ponts, fleuve infranchissable ailleurs, terres d'origine). Branche /map sur ces vraies données en lecture, avec Supabase Realtime.
```

### Étape 3 : connexion wallet

```text
Lis SPEC.md. Ajoute Solana Wallet Adapter (Phantom, Solflare, Backpack) et Sign-In With Solana : /api/auth/nonce et /api/auth/verify avec nonce unique de 5 minutes, session en cookie httpOnly. Crée la page /join (choix de faction avec plafond de 35 %) et la page /me. Valide toutes les entrées avec Zod.
```

### Étape 4 : lecture des soldes on-chain

```text
Lis SPEC.md. Implémente la synchronisation des soldes avec Helius pour le mint TOKEN_MINT de la config : webhook /api/webhooks/helius (secret vérifié, solde toujours relu par RPC), calcul de l'ancienneté pondérée et de la force selon les règles 1, 2 et 6, historique dans balance_history, tâche de réconciliation toutes les 10 minutes. Pour les tests, utilise un token SPL que je créerai sur devnet.
```

### Étape 5 : déployer, retirer, déplacer

```text
Lis SPEC.md. Implémente /api/deploy, /api/withdraw et /api/move via une fonction Postgres transactionnelle unique qui verrouille le joueur et applique les règles 4 et 5 (adjacence, plafond par case, cooldown, recalcul du propriétaire, égalité au défenseur). Relis le solde on-chain avant chaque déploiement. Ajoute les animations de la DA (pions dessinés à la plume, lavis qui se diffuse, bords qui se consument, trait de plume). Écris des tests pour chaque règle.
```

### Étape 6 : score et classements

```text
Lis SPEC.md. Implémente le tick de score horaire avec pg_cron (règle 7, force minimale de l'heure, cases bonus, Renown individuel), la page /ranking et la page de chaque Bannière /banner/[name] : bannière et vignette de la terre d'origine en en-tête, territoire actuel (mini-carte et nombre de cases), membres, top 10 des contributeurs en Renown, historique des points de la saison en graphique, et lien Telegram de la faction (FACTION_TELEGRAM_LINKS dans la config). Affiche le score des factions en haut de /map (5 bannières miniatures) et dans le panneau latéral. Toutes les heures en UTC. Ajoute des tests.
```

### Étape 7 : saisons, événements, archives, admin

```text
Lis SPEC.md. Implémente le cycle de saison (règle 8 : glas, archivage, reset, retour en réserve, Hall of Fame, badges), les événements Le Tribut, La Peste et La Ruée (règle 9, annoncés 6 h avant), la page /archive et la page /admin réservée au wallet admin défini en variable d'environnement. Animation de carte roulée et scellée à la cire.
```

### Étape 8 : accueil, onboarding, finitions

```text
Lis SPEC.md. Crée la page d'accueil (grimoire qui s'ouvre sur la carte en direct, onboarding en 3 parchemins, compte à rebours), la page /rules illustrée avec l'avertissement sur les risques, le parcours guidé du premier déploiement, le bouton de capture de carte pour X et les sons optionnels. Vérifie le rendu mobile de chaque page.
```

### Étape 9 : revue de sécurité et mise en ligne

```text
Fais une revue de sécurité complète du projet en te basant sur la section Anti-triche de SPEC.md : RLS, secrets, validation des entrées, transactions, rate limiting, webhooks. Ensuite, attaque le site de l'extérieur comme le ferait un hacker : avec seulement l'URL et la clé publique Supabase, essaie de lire, créer, modifier et supprimer des lignes dans chaque table et chaque colonne, d'appeler chaque route API sans session ou avec la session d'un autre wallet, et de dépasser les règles du jeu. Lance aussi les Security Advisors de Supabase. Corrige tout ce que tu trouves, puis lance tous les tests. Prépare ensuite le déploiement sur Vercel et liste-moi les variables d'environnement à renseigner.
```

## Lancement du token et points juridiques

Le token se lance seulement quand le jeu tourne déjà, après une saison 0 de test. Le premier acheteur doit pouvoir jouer dans la minute.

### Séquence de lancement

1. **Saison 0 (7 jours, sans token)** : le jeu tourne sur devnet avec des « soldats d'entraînement » distribués aux testeurs. Tu corriges les bugs, règles les paramètres et récupères des captures de la carte.
2. **Jour J** : création du token sur pump.fun. Pas de presale. Le dev buy est petit et annoncé publiquement, avec l'adresse du wallet.
3. **Jour J + 5 min** : le mint est renseigné dans la config, l'adresse de la bonding curve est ajoutée aux comptes exclus, et le site est redéployé.
4. **Jour J + 24 h** : début de la saison 1. Les premiers acheteurs ont 24 h pour choisir leur faction et s'organiser.
5. **Migration vers un DEX** (quand la bonding curve est complète) : ajoute l'adresse du nouveau pool aux comptes exclus.

Utilisation des frais créateur : 10 % gardés dans un wallet dédié puis remis à la mairie de Saint-Martin-de-Queyrières pour la chapelle de Sachas, et 90 % rachetés et brûlés, chaque dimanche, sur deux wallets publics (voir « La Dîme », page `/tithe`).

### Points juridiques à vérifier

Je ne suis pas avocat. Ces points sont des pistes à creuser, pas des conclusions.

- **Jeux d'argent (ANJ)** : en France, un jeu qui combine sacrifice financier, espérance de gain et intervention du hasard peut être qualifié de jeu d'argent. Le design a donc été pensé sans hasard et sans récompense monétaire (Hall of Fame et badges uniquement). Avant d'ajouter des récompenses en tokens, il faut vérifier ce point.
- **MiCA** : le règlement européen sur les crypto-actifs peut imposer des obligations, comme un livre blanc, à celui qui offre un crypto-actif au public. Il faut vérifier si un lancement sur pump.fun te qualifie d'offreur et si une exemption s'applique.
- **Communication** : ne jamais présenter le token comme un investissement ni promettre de hausse. La page /rules affiche clairement que le token n'a pas de valeur garantie et que l'on peut tout perdre.
- **CGU et confidentialité** : le site stocke des adresses de wallet. Il faut des conditions d'utilisation et une politique de confidentialité conformes au RGPD.
- **Nom** : vérifier que « $WERGILD » et le nom du site ne reprennent pas une marque existante avant de dépenser du temps sur l'identité.

### Questions ouvertes

- Soldats par token : 0,001 est validé. Le plafond de 20 000 de force par case reste à ajuster après la saison 0.
- Noms des 5 Bannières : validés (The Goblins, The Changelings, The Knaves, The Unburied, The Wretches). Reste à vérifier qu'aucun ne reprend une marque existante.

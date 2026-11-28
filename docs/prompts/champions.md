Lis SPEC.md avant toute tâche. Les règles du jeu et la DA qui y figurent font foi.

# Champions : recoloriage par faction et affichage animé

## Contexte

Les 6 images des champions (Serf, Levy, Man-at-arms, Knight, Lord, King) sont déjà dans le projet, sur fond transparent :

- `public/champions/masters/serf.webp`
- `public/champions/masters/levy.webp`
- `public/champions/masters/man-at-arms.webp`
- `public/champions/masters/knight.webp`
- `public/champions/masters/lord.webp`
- `public/champions/masters/king.webp`

Les deux planches d'origine sont dans `public/champions/masters/sheets/`, pour info :

- `low-ranks.webp` : Serf, Levy, Man-at-arms ;
- `high-ranks.webp` : Knight, Lord, King.

Le tabard, le bouclier et le drapeau sont en magenta, pour être recolorés aux couleurs de chaque faction. Attention, ce n'est pas exactement `#FF00FF` : la moyenne mesurée est autour de `#F501EA` (R ≈ 243–247, G ≈ 1–3, B ≈ 232–244), avec des pixels de bord mélangés au contour noir. La détection doit donc être progressive, pas une égalité de couleur.

Ne touche pas à la logique de score ni à la carte. Tout le texte du site reste en anglais. Ne commit ni ne push sans me le demander.

## Étape 0 : vérification

Avant toute modification, fais un `git status` et un `git diff`, et résume-moi en 5 lignes ce qui a déjà été fait avec ces images. Ne casse rien de ce qui marche.

Pour info, une première version existe déjà dans l'arbre de travail, pas encore commitée. Elle est en entier dans `src/components/map/Champion.tsx`, `scripts/gen-champions.mjs`, `public/champions/*-mask.webp` et la classe `.champion-tint` de `src/app/globals.css` :

- **Recoloriage :** il se fait dans le navigateur, avec un calque `--banner` en `mix-blend-mode: multiply`, masqué par un fichier `*-mask.webp`.
- **Animations :** respiration, survol, reflet, flash de rang, pause hors écran et onglet caché, `prefers-reduced-motion`.
- **Rangs et King :** `src/lib/game/ranks.ts`, le champ `king` de `/api/me`, et `?tokens=` / `?king` sur `/map?demo` pour prévisualiser un rang.

La nouvelle méthode, ci-dessous, remplace le recoloriage dans le navigateur. Une fois qu'elle marche, supprime :

- `.champion-tint` ;
- les fichiers `*-mask.webp` ;
- les anciens `public/champions/N-rang.webp` ;
- `scripts/gen-champions.mjs`.

Garde les animations et la logique de rang.

## Étape 1 : recoloriage, une fois au build, pas dans le navigateur

- Crée `scripts/build-champions.mjs`, avec `sharp`, déjà installé. Il lit les 6 originaux de `public/champions/masters/` et génère, pour chaque rang et chaque faction, `public/champions/{rang}-{faction}.webp` :
  - rangs : `serf`, `levy`, `man-at-arms`, `knight`, `lord`, `king` ;
  - factions : les `id` de `src/lib/factions.ts`.
- **Couleurs :** lis-les dans `src/lib/factions.ts` (champ `color`), sans recopier les hex. Pour mémoire : Wretches #B3261E, Changelings #2E7D4F, Goblins #2B5FA8, Unburied #6B3FA0, Knaves #C9A227.
- **Détection du magenta :**
  - calcule pour chaque pixel un score magenta progressif, de 0 à 1 : R et B élevés, G faible ;
  - mélange la couleur de faction selon ce score, pour que les bords se fondent avec les contours noirs, sans aucun liseré rose ;
  - garde l'ombrage du dessin : la luminosité du pixel d'origine module la couleur de faction.
- **Réalisme du tissu (indispensable, sinon le tabard fait aplat) :**
  - un bruit de texture de tissu léger, ±6 % de luminosité, stable, avec une graine fixe ;
  - un assombrissement progressif vers les bords de la zone colorée, pour simuler les plis et le volume ;
  - un léger dégradé de lumière venant du haut à gauche.

  Le tissu doit avoir le même rendu « enluminure texturée » que le reste du dessin.
- **Serf :** il n'a pas de couleur de faction. S'il contient du magenta, remplace-le par un crème usé (#D8C9A3), avec la même texture. Ses 5 fichiers de faction sont donc identiques. Tu peux n'en générer qu'un seul (`serf.webp`) si le composant le gère.
- **Taille :** hauteur de 660 px au plus (3 × 220 px pour les écrans Retina), largeur proportionnelle, WebP qualité ~85 avec alpha.
- **Contrôle final :** le script vérifie qu'il ne reste aucun pixel magenta dans les fichiers générés. Un pixel est magenta si son score dépasse 0,15, en ignorant les pixels quasi transparents. Sinon, il affiche le nombre de pixels en faute par fichier et sort avec un code d'erreur.
- **Script npm :** ajoute `"build:champions": "node scripts/build-champions.mjs"` dans `package.json`. Les images générées sont commitées. Le script n'est pas lancé au déploiement Vercel.
- **Page de test :** crée `/dev/champions` (`src/app/dev/champions/page.tsx`). Elle affiche les 6 rangs × 5 factions en grille, sur fond sombre, avec le nom du rang et de la faction sous chaque image, pour que je contrôle le résultat. Elle n'est accessible qu'en développement (`notFound()` en production).

## Étape 2 : affichage dans le panneau Champion

- Le composant `src/components/map/Champion.tsx` charge l'image correspondant au rang et à la faction du joueur : `/champions/{rang}-{faction}.webp`. Sous 1 000 tokens, pas de rang : la figure du Serf, à 40 % d'opacité.
- **Conteneur :** hauteur fixe de 220 px, image en `object-fit: contain`, centrée, pieds alignés en bas (`object-position: 50% 100%`). Le King, assis sur son trône, est plus large : il doit tenir dans le cadre sans être coupé. Le Lord a un drapeau qui monte haut : pareil.
- **Fond :** garde l'arche aux couleurs de la bannière, derrière le personnage (variable CSS `--banner`, 25 % d'opacité).
- **Sous le personnage :** le nom du rang, puis « X tokens to [rang suivant] ». Pour le King : « The largest holder of [Banner] ». Pour un Lord qui n'est pas King : « Hold the most of [Banner] to be King ».

## Étape 3 : les rendre vivants (uniquement transform et opacity, rien d'autre)

- **Repos :**
  - une respiration : `scaleY` de 1 à 1.015, origine en bas au centre, 4 s, en boucle, ease-in-out ;
  - un balancement très léger : `rotate` ±0.4deg, 7 s, en boucle, décalé de la respiration. Il est sur un élément séparé, pour que les deux transforms ne s'écrasent pas.
- **Survol :** `translateY(-4px)` + `rotate(-1deg)` en 250 ms, et une ombre dorée elliptique sous les pieds qui apparaît (opacity).
- **Reflet :** un éclat doré diagonal traverse le personnage toutes les 6 s. Il est masqué par la forme du personnage (`mask-image` avec l'image elle-même), seulement pour Knight, Lord et King.
- **Changement de rang :** un flash doré, et le nouveau personnage arrive par `translateY(10px)` → 0 et opacity 0 → 1, en 500 ms. Le dernier rang vu est gardé dans `localStorage` par wallet : une première visite n'est pas une promotion.
- **Pause :** toutes les animations s'arrêtent hors écran (IntersectionObserver) ou quand l'onglet est caché (`visibilitychange`). Avec `prefers-reduced-motion`, rien ne bouge : pas de reflet, pas de flash.
- **Chargement :** images en `loading="lazy"`. Ne précharge que l'image du rang actuel et celle du rang suivant, pour la faction du joueur.

## Étape 4 : vérification

- Lance `npm run build:champions` et montre-moi la sortie, contrôle magenta compris.
- Ouvre `/dev/champions` et fais une capture : 30 images, aucun rose visible, tissu texturé.
- Ouvre `/map?demo&tokens=2000` (Serf), `&tokens=2000000` (Knight), `&king` (King). Vérifie le panneau sur ordinateur (1440 × 900) et sur mobile (390 × 844), avec des captures.
- Lance `npx tsc --noEmit`, `npx eslint src` et `npm test`.
- Mets à jour SPEC.md : le paragraphe du Champion dans la description du panneau de droite.
- Résume-moi ce qui a été fait, puis demande-moi avant de commit et push.

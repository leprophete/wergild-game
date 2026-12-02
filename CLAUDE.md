# $WERGILD — consignes permanentes pour Claude Code

Lis SPEC.md avant toute tâche. Les règles du jeu et la DA qui y figurent font foi.
En cas de conflit entre une demande et SPEC.md, signale-le avant de coder.

## Le projet
Site Next.js 15 (App Router, TypeScript, Tailwind) du jeu de conquête médiéval adossé au memecoin $WERGILD sur Solana.
Données : Supabase. Soldes on-chain : Helius. Hébergement prévu : Vercel.
Le propriétaire ne code pas : explique simplement ce que tu fais, sans jargon inutile.

## Langue
- Tout le texte visible du site est en **anglais**.
- Tes réponses au propriétaire sont en **français**.

## Règles absolues
- **Aucun secret dans le code ni dans git.** Tout passe par `.env.local` (jamais commité) ou les réglages Vercel. Seules les variables `NEXT_PUBLIC_*` sont publiques.
- Le dépôt reste **privé** jusqu'au lancement. Ne pousse rien vers un dépôt public.
- **Jamais de fausses données affichées comme réelles** : pas de faux joueurs, faux volumes, fausse activité. Données factices autorisées seulement en local pour tester, puis retirées.
- **Ne parle jamais du prix du token** dans le site (pas de « to the moon », pas de promesses de gain).
- Pas d'angle juridique ou de pseudo-mentions légales inventées.
- Toute entrée d'API est validée avec Zod. Chaque règle du jeu est couverte par un test.

## Direction artistique
- Polices lisibles : EB Garamond ≥ 17 px pour le texte courant, IM Fell pour les titres.
- **Pas d'animations d'encre** (taches, coulures qui s'étalent).
- Respecte la palette, les bannières et les ornements de SPEC.md. Réutilise les assets de `public/` avant d'en créer.

## Façon de travailler
- Une tâche = un périmètre. Ne modifie pas de fichiers hors du sujet demandé sans le dire.
- Avant de toucher à `src/app/globals.css` ou à un composant partagé, préviens : d'autres sessions peuvent y travailler en parallèle.
- Après chaque changement : `npm run lint`, `npm test`, puis `npm run build` si la tâche est finie.
- Vérifie visuellement dans le navigateur (desktop + mobile) et range les captures dans `screenshots/`.
- Commits petits et clairs, en anglais. Ne pousse pas sans qu'on te le demande.
- Termine par un résumé court en français : ce qui a changé, comment le vérifier, ce qui reste.

## Travail avec Claude (chat)
Le propriétaire prépare aussi des assets et des prompts avec Claude dans le chat :
- les images, vidéos et sons arrivent dans `public/` (sous-dossiers par usage : `video/`, `factions/`, `chapel/`…) ;
- les prompts longs sont rangés dans `docs/prompts/`.
Utilise ces fichiers tels quels ; si un asset manque ou a un mauvais format, dis-le au lieu de le remplacer par un placeholder.

## Commandes
- `npm run dev` : serveur local
- `npm test` : tests des règles du jeu
- `npm run lint` / `npm run build`
- `npm run devnet` : token de test sur devnet

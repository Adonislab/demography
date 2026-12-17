# Scénario — Studio numérique

Studio Next.js pour explorer localement des données démographiques et créer des récits visuels avec Replicate.

## Démarrer

Prérequis : Node.js 20.9 ou supérieur.

```bash
npm install
cp .env.example .env.local
```

Créez un jeton sur [Replicate](https://replicate.com/account/api-tokens), puis ajoutez-le dans `.env.local` :

```dotenv
REPLICATE_API_TOKEN=r8_...
```

Le jeton est utilisé uniquement côté serveur. Ne le préfixez pas avec `NEXT_PUBLIC_` et ne le partagez pas. `.env.local` est ignoré par Git. En production, configurez le secret dans le gestionnaire de secrets de votre hébergeur.

Lancez l'application :

```bash
npm run dev
```

Ouvrez [http://localhost:3000](http://localhost:3000).

## Outils du studio

- **Image** — génère une illustration avec `black-forest-labs/flux-schnell` ; formats d’image prédéfinis, prompt jusqu’à 2000 caractères.
- **Génération vidéo** — utilise `pixverse/pixverse-v6` en texte vers vidéo, image vers vidéo ou transition entre une première et une dernière image. Réglages : format, durée, qualité, graine facultative, prompt négatif, audio et multi-plans.
- **Montage** — assemble au moins deux images en séquence WebM avec un fondu simple. Ajoutez facultativement un fichier audio local (démarre au début et est limité à la durée du montage) et un texte incrusté sur chaque image; le rendu se fait dans le navigateur.
- **Atelier démographie** — lit un CSV dans le navigateur, détecte les colonnes numériques, trace un graphique et l’exporte en image pour la bibliothèque du studio.

Pour raconter une scène, décrivez le sujet, son intention, l'action visible, le décor, l'évolution du mouvement, l'ambiance et l'image finale souhaitée. Un contraste ou un changement visuel clair aide à structurer un scénario captivant.

Les appels serveur sont :

- `POST /api/studio/images` — JSON `{ "prompt": "...", "aspectRatio": "16:9" }`.
- `POST /api/studio/videos` — formulaire multipart avec le mode, le prompt, les options vidéo et, selon le mode, une ou deux images.

Les générations Replicate peuvent entraîner des frais selon le modèle et les options choisis. Le studio ne calcule ni n'affiche d'estimation de prix. Vérifiez les tarifs directement sur Replicate avant de générer.

## Données et déploiement

Les CSV sont analysés localement et ne sont pas envoyés au serveur. Le montage WebM est également local. Une demande de génération envoie le prompt et, pour l'animation, l'image choisie à Replicate.

L'application n'inclut pas encore de comptes utilisateurs, de quotas ni de limitation de débit. Avant une ouverture publique, ajoutez une authentification et des limites d'utilisation pour éviter des générations non autorisées ou des frais inattendus.

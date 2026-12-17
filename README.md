# Scénario

Studio de création de vidéos text-to-video avec Next.js et le modèle officiel PixVerse V6 sur Replicate.

## Démarrer

Prérequis : Node.js 20.9 ou supérieur.

```bash
npm install
cp .env.example .env.local
```

Créez un jeton sur [Replicate](https://replicate.com/account/api-tokens), puis remplacez la valeur d'exemple dans `.env.local` :

```dotenv
REPLICATE_API_TOKEN=r8_...
```

Ne préfixez pas ce secret avec `NEXT_PUBLIC_` et ne le partagez jamais. `.env.local` est ignoré par Git. En hébergement, configurez le jeton dans le gestionnaire de secrets du fournisseur.

Lancez l'application :

```bash
npm run dev
```

Ouvrez [http://localhost:3000](http://localhost:3000). La génération et le suivi passent par les routes serveur `/api/predictions`; le navigateur ne reçoit jamais le jeton Replicate.

## Modèle

L'application utilise `pixverse/pixverse-v6` et prend en charge :

- texte vers vidéo, image vers vidéo et transition entre une première et une dernière image ;
- formats 16:9, 9:16 et 1:1, durées 5, 8, 10 et 15 secondes, résolutions 360p à 1080p ;
- graine facultative, prompt négatif, audio généré et génération multi-plans (sauf pour les transitions).

Les images doivent être accessibles publiquement par Replicate. L'interface n'affiche pas d'estimation de prix ; les exécutions restent facturées par Replicate selon son tarif courant.

## Mise en production

Le jeton reste côté serveur, mais l'API de création est facturable et cette base ne comprend pas de comptes utilisateurs, de quotas ni de limitation de débit. Avant d'ouvrir l'application au public, protégez la création par une authentification et une limitation de débit/quota par utilisateur. Configurez également le jeton Replicate comme secret côté hébergeur et surveillez vos dépenses.

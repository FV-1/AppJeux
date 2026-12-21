# Relais AppJeux

Petit Cloudflare Worker (plan gratuit) qui appelle IGDB, SteamGridDB et Steam avec des clés gardées sur le serveur.
AppJeux s'en sert quand l'utilisateur n'a pas renseigné ses propres clés. Les clés ne sont jamais dans l'appli ni
dans ce dépôt : ce sont des secrets Cloudflare.

Seules les requêtes dont AppJeux a besoin passent (voir `worker.js`) ; tout le reste répond 404. Les réponses
sont gardées en cache (1 jour, 10 min pour la liste Steam) et rien n'est journalisé.

## Déployer (une fois)

Dans un terminal, depuis ce dossier `relay` :

1. `npx wrangler login` : ouvre le navigateur pour autoriser Wrangler sur ton compte Cloudflare.
2. `npx wrangler deploy` : publie le relais et affiche son adresse, `https://appjeux-relais.<ton-sous-domaine>.workers.dev`.
3. Les clés, une par commande ; chacune demande la valeur, que tu colles (elle ne s'affiche pas) :
   - `npx wrangler secret put IGDB_CLIENT_ID`
   - `npx wrangler secret put IGDB_CLIENT_SECRET`
   - `npx wrangler secret put SGDB_KEY`
   - `npx wrangler secret put STEAM_KEY`
4. Mettre l'adresse du relais dans `src/shared/relay.ts` (`relay.url`), puis publier une version d'AppJeux.

Changer une clé : relancer `npx wrangler secret put NOM`. Pas besoin de republier AppJeux.

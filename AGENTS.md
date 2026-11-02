# Consignes du projet

- Ne pas construire, empaqueter ou publier l’application après une modification sans une demande explicite de l’utilisateur de lancer un build. Cela inclut `npm run build`, `npm run dist`, `npm run release`, `electron-vite build` et `electron-builder`.
- Les modifications de code, les tests et la vérification TypeScript restent autorisés sans build de l’application.
- Une demande de build (« build », « construis », « compile ») signifie publier une mise à jour : lancer `npm run release -- "<notes>"`, pour que l’appli installée voie la nouvelle version dans son dossier de mises à jour. `npm run build` seul ne compile que `out/` : l’appli installée ne le voit pas. Avant, ajouter les nouveautés dans « Non publié » du CHANGELOG.
- Après extraction réussie, ranger directement les fichiers dans le sous-dossier portant le nom du jeu et supprimer les archives téléchargées. En cas d’échec, conserver les archives.

# Comparaison du téléchargement d'un seul fichier

Mesure locale avec le moteur Electron installé, sans build de l'application.
Même fichier de 24 Mio, trois essais par configuration, en alternant avant/après.
Avant : ParallelDownloading désactivé. Après : ParallelDownloading activé.
Le serveur HTTP local accepte les plages et limite chaque connexion à 64 Kio toutes les 40 ms.

| Essai | Avant | Après |
| --- | ---: | ---: |
| 1 | 18,098 s | 6,231 s |
| 2 | 18,042 s | 6,185 s |
| 3 | 18,031 s | 6,193 s |

Moyenne : 18,057 s avant, 6,203 s après. Débit moyen : 1,329 Mio/s avant,
3,869 Mio/s après, soit environ +191 % de débit et 65,6 % de temps en moins.
Une seule requête avant, trois connexions sur le même fichier après.
Les six fichiers ont la même empreinte SHA-256 :
`20b8d9d1dc67385ff5744904c430739aabd6823054762a5f955c00ea9825217d`.

Ce résultat concerne uniquement le scénario local avec limitation par connexion.
Il ne mesure ni GoFile ni MEGA, ni une connexion Internet réelle. Les modifications
propres au moteur MEGA ne sont pas évaluées par ce benchmark.
Une limite globale par compte, par adresse IP ou par connexion Internet peut empêcher ce gain.

Reproduction : lancer `node_modules/electron/dist/electron.exe scripts/check-parallel-download.cjs --baseline`
puis la même commande sans `--baseline`, trois fois en alternant.
Les sorties des essais sont conservées dans `.checks-downloads/benchmark-*.log`.

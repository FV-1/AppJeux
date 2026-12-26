# Guide détaillé d'AppJeux

Le fonctionnement d'AppJeux en détail. Pour la présentation générale, voir le [README](../README.md).

**Sommaire**

- [Installer](#installer)
- [Développer](#développer)
- [Publier une mise à jour](#publier-une-mise-à-jour)
- [Transition au lancement d'un jeu](#transition-au-lancement-dun-jeu)
- [Catalogue Nintendo Switch et IGDB](#catalogue-nintendo-switch-et-igdb)
- [Téléchargements](#téléchargements)
- [VirusTotal](#virustotal)
- [Interface en mode manette](#interface-en-mode-manette)
- [Compatibilité manette (DualSense)](#compatibilité-manette-dualsense)
- [Temps de jeu, statuts et sauvegardes](#temps-de-jeu-statuts-et-sauvegardes)
- [Debug](#debug)
- [Organisation du code](#organisation-du-code)

---

## Installer

- Télécharger `AppJeux-Setup-….exe` depuis la [dernière release](https://github.com/FV-1/AppJeux/releases/latest) (ou le dernier installateur de `dist/`).
- L'installateur n'est pas signé : sur SmartScreen, cliquer **Informations complémentaires › Exécuter quand même**.
- Les données (bibliothèque, images en cache, sauvegardes) sont dans `%APPDATA%\appjeux`.

## Développer

```sh
npm install
npm run dev        # mode développement, rechargement à chaud
npm test           # tests (Vitest)
npm run typecheck  # vérification TypeScript
npm run check      # les deux à la suite
npm run dist       # construit l'installateur dans dist/
npm run clean      # vide out/, garde les deux derniers installateurs
```

| Élément | Rôle |
| --- | --- |
| `out/` | Compilation Electron, recréée depuis `src/` à chaque build. Ignorée par Git. |
| `dist/` | Installateurs (les deux derniers sont gardés). |
| `APPJEUX_DATA=<dossier>` | Lance l'appli sur un autre dossier de données, pour tester sans toucher à la vraie bibliothèque. |

## Publier une mise à jour

```sh
npm run release -- "Nouveautés de la version"          # 0.9.34 → 0.9.35
npm run release -- "Nouveautés de la version" minor    # 0.9.34 → 0.10.0
```

**Ce que fait le script**

1. Augmente la version et construit l'installateur.
2. Le dépose avec `derniere-version.json` dans `%LOCALAPPDATA%\AppJeux-mises-a-jour` (ou `APPJEUX_UPDATES`). Les deux dernières versions sont gardées.
3. Commit « AppJeux X.Y.Z », tag `vX.Y.Z` et push sur `origin/main`.
4. Le tag lance le workflow **Release** : vérification du tag, `npm run check`, build Windows, puis release GitHub avec les notes du CHANGELOG (environ 10 min, à suivre dans **Actions**).

**Côté appli installée**

- Vérifie le dossier local et les releases GitHub au démarrage, au retour sur l'appli et toutes les 15 min (GitHub au plus toutes les 10 min, sauf « Vérifier maintenant »).
- Affiche une bannière, télécharge l'installateur, vérifie sa taille et son SHA-256, puis l'installe en silence (`/S --force-run`).

**Bon à savoir**

- Hors ligne : la version locale est quand même publiée, et le script affiche les `git push` à refaire.
- `APPJEUX_NO_GITHUB=1` : publication locale uniquement.
- Reconstruire une release déjà taguée : **Actions › Release › Run workflow** avec le tag (ex. `v0.9.18`).
- Le workflow **Vérifications** lance TypeScript et les tests à chaque push sur `main` et sur chaque PR.

## Transition au lancement d'un jeu

Réglage : **Paramètres › Général › Animation plein écran au lancement des jeux** (activé par défaut).

- Affiche la bannière et le logo du jeu (sinon la jaquette et le titre), sur l'écran du launcher.
- Ne s'efface qu'une fois la fenêtre du jeu visible, assez grande et stable. Pour Eden, son titre doit aussi identifier un jeu.
- Ne force jamais le premier plan et ne reprend pas le focus après un Alt+Tab.
- Respecte le réglage Windows de réduction des animations.

| Action | Effet |
| --- | --- |
| **Échap**, **B / Retour** ou **Masquer** | Retire l'écran sans arrêter le jeu |
| Après 20 s | Bouton **Afficher les fenêtres** (connexion, mise à jour du jeu…) |
| Après 3 min | La transition se retire d'elle-même ; le suivi de session continue |
| Échec du lancement | AppJeux revient au premier plan |

## Jeux gratuits

La page **Jeux gratuits** réunit les jeux payants offerts pour un temps : boutique Epic Games (en cours et à venir), Steam (jeux à -100 %) et [GamerPower](https://www.gamerpower.com) pour GOG, Itch.io, IndieGala et les autres. Relevé toutes les 15 minutes, et dès qu'une offre connue commence ou se termine. Un clic sur un jeu ouvre sa fiche (Steam, sinon IGDB, seulement si le nom est identique et le prix proche ; sinon le texte de l'offre). **Récupérer** ouvre la page de l'offre dans ton navigateur ; aucune clé ni aucun compte n'est demandé par AppJeux. Si une source ne répond pas, ses dernières offres connues restent affichées.

## Catalogue Nintendo Switch et IGDB

Dans **Découvrir**, les onglets PC et Switch ont chacun leurs filtres, leur recherche et leur tri, mémorisés.

| Onglet | Filtres spécifiques |
| --- | --- |
| **PC** | Grandes licences, AAA, tri « Grandes licences en premier », **Filtres › Licence** pour une série précise |
| **Switch** | Catalogue NX Archive : Grandes licences, Nintendo, LEGO, Mario, Zelda, Pokémon, Exclusivités Switch (confirmées par IGDB) |

- Les listes Grandes licences / AAA sont maintenues à la main dans `src/shared/discoverFilters.ts`. Une licence connue ne rend pas tous ses jeux AAA.
- Pas de prix ni de promotions dans l'appli.

**Enrichissement des fiches Switch**

| Source | Apporte |
| --- | --- |
| **IGDB** | Titres, descriptions, captures, bandes-annonces YouTube |
| **SteamGridDB** | Jaquettes verticales, fonds et logos (prioritaires sur IGDB) |
| **Steam** | Description française et vidéos, si IGDB identifie une version Steam (signalées « version PC ») |

- Cache : `nxarchive-igdb.json`, actualisé tous les 7 jours. Une fiche ouverte est enrichie à la demande.
- Sans clé ni correspondance, les infos NX Archive restent affichées.
- Les exclusivités Switch ne reçoivent jamais les médias d'un autre jeu.
- Modifier une fiche ou ses visuels : seulement pour les jeux de la Bibliothèque, dans **Réglages › Fiche et visuels**.

## Téléchargements

**Sources prises en charge** : liens directs, MEGA (fichier ou dossier), GoFile.

**Où vont les fichiers**

| Type | Dossier |
| --- | --- |
| Jeu PC | Un sous-dossier par jeu dans le dossier choisi (aussi ajouté comme Dossier de bibliothèque) |
| Jeu Switch (NSP/XCI seul) | Directement dans le premier dossier Switch de **Paramètres › Émulation** |
| Jeu Switch (archive) | Sous-dossier au nom du jeu dans ce même dossier |

Les mises à jour et DLC Switch sont à installer dans Eden.

**Après le téléchargement**

1. Extraction (ZIP, RAR, 7z, TAR) dans un dossier temporaire.
2. Rangement à plat : `D:\Jeux\Abzu\AbzuGame.exe`, sans dossier intermédiaire. Aucun fichier existant n'est écrasé.
3. Scan ciblé : le jeu rejoint la Bibliothèque, sa fiche est cherchée en arrière-plan.
4. Si tout a réussi, l'archive (et toutes ses parties) est supprimée. En cas d'échec, elle est gardée.

**Extraction : cas particuliers**

- RAR : `UnRAR.exe` de WinRAR s'il est installé, sinon le `tar.exe` de Windows. Certains gros RAR demandent WinRAR.
- Archives en plusieurs parties : attend que toutes les parties soient dans le même dossier.
- Archive protégée par mot de passe ou format non pris en charge : extraction manuelle.
- Archive qui ne contient qu'un installateur : à lancer soi-même, puis ajouter le dossier d'installation. **Rien n'est jamais exécuté automatiquement.**

**Suivi et commandes**

- Progression, débit, temps restant ; **Pause**, **Reprendre**, **Arrêter**, **Relancer**.
- **Effacer l'historique** retire les lignes terminées, sans toucher aux fichiers.
- Fermer la fenêtre garde AppJeux dans la zone de notification ; **Quitter** arrête les transferts (à relancer ensuite).
- Historique : `telechargements.json` dans le dossier de données.

**GoFile** : si le lien renvoie une page web, AppJeux ouvre le site dans sa propre session et réessaie (3 fois maximum). Si une action est demandée sur le site, une fenêtre GoFile s'ouvre.

**Limites** : quotas MEGA, reprise des liens directs selon le serveur. Une page HTML n'est jamais enregistrée comme archive.

## VirusTotal

**Activer** : enregistrer sa [clé API VirusTotal](https://www.virustotal.com/gui/my-apikey) dans **Paramètres › VirusTotal**. Elle est chiffrée par Windows (`virustotal-key.bin`) et jamais renvoyée à l'interface. Sans clé, le module est inactif.

**Fonctionnement**

1. Calcul du SHA-256 de l'archive (et de chacune de ses parties).
2. Recherche d'un rapport existant avant l'extraction.
3. Archive signalée, inconnue ou non vérifiée : elle reste **en attente de ta décision**. Extraire malgré tout demande une confirmation.

- Vérification manuelle possible depuis les téléchargements et les fiches (détections, date, lien vers le rapport).
- **Envoyer l'archive pour analyse…** envoie le fichier lui-même, après confirmation, jusqu'à 650 Mo. VirusTotal peut le partager avec ses partenaires.
- API publique gratuite : 4 requêtes/min, 500/jour. AppJeux espace les requêtes.

> ⚠️ Zéro détection ne garantit pas l'absence de virus, et l'analyse d'une archive ne couvre pas forcément tous ses fichiers.

## Interface en mode manette

| Écran | Commandes |
| --- | --- |
| Barre du haut | LB / RB pour changer d'onglet |
| **Options** | Grille de catégories (Manette, Vibrations et DualSense, Audio, Affichage, Démarrage) ; A ouvre, B revient |
| **Téléchargements** | A : pause / reprise / relance · X : arrêter (second appui) · Y : effacer l'historique |
| **Statistiques** | A ou X : détail du jeu (temps total, sessions, moyenne, record, 14 derniers jours) · B : fermer |

- L'Accueil a une rangée **Nintendo Switch**.
- Les actions définitives demandent un second appui ; toute autre touche annule.
- Les jaquettes ne sont chargées qu'autour de la sélection, pour rester fluide.

## Compatibilité manette (DualSense)

Chaque jeu a son mode, réglable dans sa fiche (**Réglages › Compatibilité manette**) ou en mode manette (actions du jeu › Compatibilité manette, ← → pour changer). Par défaut : automatique.

| Mode | Au lancement |
| --- | --- |
| **Automatique** | Jeu Steam → Steam Input · jeu compatible DualSense ou au clavier → natif · autre jeu → DS4Windows si disponible, sinon natif |
| **DualSense native** | Rien n'est lancé |
| **Manette Xbox (DS4Windows)** | Ouvre DS4Windows, attend sa manette virtuelle (15 s max), lance le jeu, le referme en fin de partie. Un DS4Windows déjà ouvert est réutilisé et laissé ouvert. |
| **Steam Input** | Jeux lancés par Steam uniquement, sinon natif |

Si le mode est impossible (DS4Windows introuvable, ViGEmBus arrêté, pas de DualSense), le jeu se lance en natif avec un message.

**Prérequis** (non installés par AppJeux)

- [DS4Windows](https://github.com/Ryochan7/DS4Windows) 3.x, profil en émulation Xbox 360
- Pilote ViGEmBus
- Recommandé : HidHide, avec la DualSense masquée et DS4Windows autorisé

**Doubles entrées signalées** : HidHide désactivé ou DualSense non masquée, DS4Windows non autorisé dans HidHide, autre manette virtuelle ou autre remappeur (DSX, reWASD, x360ce…), Steam Input actif en plus de DS4Windows.

**Détection** : en lecture seule. AppJeux ne modifie jamais HidHide et n'installe aucun pilote. Après un plantage, le DS4Windows qu'il avait ouvert est refermé au démarrage suivant (`manette-session.json`). Tout est tracé dans **Debug › Journal** (source « Manette »).

**Limites** : la déconnexion de la manette en partie est gérée par DS4Windows ; le mode automatique dépend des catégories Steam.

**Tests**

```sh
npx vitest run src/main/controllerCompat.test.ts
$env:APPJEUX_TEST_DS4 = '1'; npx vitest run src/main/controllerCompat.manual.test.ts   # essai réel, DualSense branchée
```

Essais manuels conseillés : USB puis Bluetooth, jeu Steam, jeu hors Steam en mode Xbox, DS4Windows déjà ouvert, autre remappeur ouvert, manette débranchée en partie.

## Temps de jeu, statuts et sauvegardes

| Fonction | Détail |
| --- | --- |
| **Temps de jeu** | Veille jamais comptée, parties de moins d'une minute ignorées, inactivité excluable (**Paramètres › Général › Temps de jeu**). Le total Steam est repris s'il est plus grand. |
| **Statut** | À jouer, En cours, Terminé, 100 %, Abandonné (déduit du temps de jeu tant qu'il n'est pas choisi) |
| **Note** | Sur 5, utilisée par les filtres, le tri et le tirage au sort |
| **Collections automatiques** | Depuis des filtres : **… › Créer une collection automatique** |
| **Liste de souhaits** | Le cœur d'un jeu PC dans Découvrir |
| **Sauvegarde des parties** | Fichiers de sauvegarde de chaque jeu copiés dans `sauvegardes-parties` (ou le dossier choisi) après chaque partie, 2 min après le démarrage puis toutes les 6 h, seulement s'ils ont changé ; 5 versions gardées par défaut. Onglet **Sauvegardes** de la fiche : emplacements trouvés, ajout d'un dossier, restauration (la partie actuelle est copiée avant). Réglages dans **Paramètres › Général › Sauvegardes des parties**. |
| **Sauvegardes** | `bibliotheque.precedente.json` à chaque enregistrement + une copie par jour dans `sauvegardes` (7 gardées). Restauration automatique si le fichier est abîmé. Export / import dans **Paramètres › Général › Sauvegardes**. |

**Bibliothèque** : recherche, Tous / PC / Switch, filtres en sections repliables (genres, collections, statut, favoris…), vues Grille, Liste et Bannières. Le menu **…** regroupe Sélectionner, Au hasard, Rescanner et Gérer les dossiers.

## Ambiance aux couleurs du jeu

- Couleur : `coverColor` (processus principal) prend la teinte vive dominante de la jaquette, ou de son image fixe si elle est animée, sinon de la bannière. La même sert à la barre lumineuse de la DualSense.
- Calque unique `components/Ambiance.tsx` en haut de la zone principale. La fiche dit quel jeu elle montre avec `useAmbiance(id)`, l'Accueil avec `useAmbianceFocus(id)` (jaquette survolée ou choisie au clavier après 300 ms, retour au jeu mis en avant 800 ms après).
- Opacité (`ambianceOpacity`, `lib/ambiance.ts`) : 16 % (Légère) ou 30 % (Marquée) pour un bleu moyen, corrigée par la luminance de la couleur. Réglage : **Paramètres › Apparence › Ambiance aux couleurs du jeu**.
- La bannière de la fiche s'efface par un masque, pas par un dégradé vers la couleur du fond : la teinte passe dessous sans raccord visible.

## Mode lampe torche

- `components/Torch.tsx`, posé en tête de la fiche. Actif si le réglage `horrorTorch` n'est pas coupé et que la Fiche a le thème « Horreur » (`isHorror`, `lib/torch.ts`).
- Calques en `position: fixed` sur la partie visible de `.main` (mesurée au montage et au redimensionnement) : noir avec un trou en dégradé radial à la position de la souris, grésillement, yeux, message. Ils laissent passer les clics ; seuls les boutons de la lampe en prennent.
- Batterie : −1 toutes les 900 ms, rayon `torchRadius` (280 px pleine, 0 vide). Les yeux (`EYE_SPOTS`) se cachent quand le faisceau les touche et reviennent 2,2 s plus tard hors de sa portée (`nextSpot`).
- « Allumer la lumière » ne vaut que pour la visite en cours. Réglage : **Paramètres › Apparence › Mode lampe torche sur les jeux d'horreur**.

## Ville du disque dur

- `components/DiskCity.tsx`, en bas des Statistiques ; calcul dans `lib/city.ts` (`cityLayout`, `lightOf`, `cityLine`).
- Jeux installés avec une taille, du plus gros au plus petit, sur une grille presque carrée. Hauteur : 4,4 px par Go, ramenée pour que le plus gros fasse au plus 280 px ; 1 étage affiché pour 2 Go. La ville entière est réduite au-delà de 4 colonnes (`scale3d`), les étiquettes sont contre-tournées et contre-réduites pour rester face à l'écran.
- Immeuble : 4 murs et un toit en CSS 3D (`.city-wall`, `.city-roof`), hauteur dans `--h`, fenêtres en dégradés répétés, couleur selon `lightOf` (0 jamais lancé → 1 joué ces 2 derniers jours).
- « Démolir » = la désinstallation habituelle (`uninstallGame`, avec confirmation). L'immeuble ne s'écroule qu'une fois le jeu sorti de la liste (fantôme gardé 1,3 s pour l'animation).

## Debug

Accès : **Paramètres › Développeur › Ouvrir**. Fonctionne aussi dans l'appli installée, sans DevTools.

| Vue | Contenu |
| --- | --- |
| **Données** | 14 tables (jeux, fiches, sessions, téléchargements…), recherche, filtres, tri, export CSV / JSON. Paramètres sensibles masqués. |
| **SQL** | `SELECT` / `WITH` seulement, sur une copie en mémoire. Limites : 500 lignes, 2 Mo, 5 s. Aucune écriture possible. |
| **Images** | Images présentes, manquantes, distantes ou inutilisées, avec aperçu, dimensions et poids. Aucun nettoyage depuis ce panneau. |
| **Réseau** | Requêtes de l'appli (API, images, GoFile, MEGA) : URL, statut, durée, en-têtes. Clés et jetons masqués. |
| **Journal** | Échanges IPC, erreurs et consoles. Garde les 1 000 dernières requêtes et 500 derniers événements jusqu'à la fermeture. |

## Organisation du code

```text
src/
├── main/        Processus Electron
│   ├── library.ts     Bibliothèque et Scan
│   ├── sources.ts     Fiches Steam / IGDB / SteamGridDB
│   ├── images.ts      Cache d'images
│   ├── launcher.ts    Lancement et sessions
│   ├── downloads.ts   Transferts, extraction, VirusTotal
│   ├── emulation/     Intégration Eden
│   └── windows.ts     Infos Windows via PowerShell
├── renderer/    Interface React
└── shared/      Types et filtres partagés
prototype/       Maquettes du design (hors appli)
```

**Choix techniques** : Electron plutôt que Tauri (pas de chaîne C++/Rust à installer), aucun module natif. La bibliothèque est un fichier JSON, les infos système passent par PowerShell.

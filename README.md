# AppJeux

Launcher de bureau personnel qui centralise les jeux installés sur le PC, en particulier ceux installés hors de toute plateforme. Vocabulaire : voir [GLOSSARY.md](GLOSSARY.md).

## Installer

Télécharger `AppJeux-Setup-….exe` dans la dernière [release GitHub](https://github.com/FV-1/AppJeux/releases/latest), ou lancer le dernier `AppJeux Setup … .exe` de `dist/`, ou utiliser la mise à jour intégrée. L'installateur n'est pas signé : Windows SmartScreen peut afficher « Informations complémentaires › Exécuter quand même ».

Les données (bibliothèque, images en cache) sont dans `%APPDATA%\appjeux`.

## Développer

```sh
npm install
npm run dev        # appli en mode développement, rechargement à chaud
npm test           # tests unitaires (nettoyage des noms, choix de l'exécutable, Config requise)
npm run typecheck
npm run clean      # retire out/ et les anciens installateurs ; garde les deux plus récents
npm run dist       # construit l'installateur dans dist/
```

## Publier une mise à jour

```sh
npm run release -- "Nouveautés de la version"          # 0.2.0 → 0.2.1
npm run release -- "Nouveautés de la version" minor    # 0.2.0 → 0.3.0
```

Le script augmente la version, construit l'installateur et le dépose avec `derniere-version.json` dans `%LOCALAPPDATA%\AppJeux-mises-a-jour` (ou `APPJEUX_UPDATES`). L'appli installée surveille ce dossier : une version publiée pendant qu'elle tourne est détectée en quelques secondes. Elle le relit aussi au démarrage, au retour au premier plan (au plus une fois par minute) et toutes les 15 minutes en secours (dossier absent, lecteur réseau). Elle affiche alors une bannière et un popup, et « Installer et redémarrer » lance l'installateur en silence (`/S --force-run`). Les deux dernières versions sont conservées.

Le script envoie ensuite la version sur GitHub : commit « AppJeux X.Y.Z » de tout le projet, tag `vX.Y.Z`, envoi sur la branche suivie (`origin/main`). Le tag déclenche le workflow **Release** (`.github/workflows/release.yml`) : il vérifie que le tag correspond à `package.json`, lance `npm run check`, construit l'installateur sur un Windows de GitHub et publie la release avec la section de la version du CHANGELOG et `AppJeux-Setup-X.Y.Z.exe`. Suivi dans l'onglet **Actions** du dépôt (environ 10 minutes). Si l'envoi échoue (hors ligne), la version locale reste publiée et le script affiche les deux `git push` à refaire. `APPJEUX_NO_GITHUB=1` s'en tient au dossier local.

Pour reconstruire la release d'une version déjà taguée : Actions › Release › **Run workflow**, avec son tag (`v0.9.18`) ; l'installateur de la release est remplacé. Le workflow **Vérifications** lance TypeScript et les tests à chaque envoi sur `main` et sur chaque pull request.

`APPJEUX_DATA=<dossier>` lance l'appli sur un autre dossier de données (utile pour les essais).

`out/` est le dossier de compilation d'Electron (processus principal, preload et interface). Il est nécessaire au lancement de la version compilée et à la fabrication de l'installateur ; il est recréé depuis `src/` à chaque compilation et ignoré par Git. La publication le nettoie avant compilation pour éviter d'embarquer d'anciens fichiers. `dist/` contient les installateurs et la version décompressée utilisée pour leur création. La publication conserve les deux derniers installateurs dans `dist/` et dans le dossier de mises à jour. Les fichiers temporaires d'essai ne sont pas inclus dans l'application.

## Transition au lancement d’un jeu

L’option **Paramètres › Général › Animation plein écran au lancement des jeux**, activée par défaut, affiche la bannière et le logo du jeu avec un indicateur animé. La page est peinte avant de masquer AppJeux et de lancer le jeu PC ou Eden. Elle s’affiche sur l’écran du launcher ; les autres écrans restent disponibles. Sans logo, la jaquette et le titre prennent le relais. L’animation respecte la préférence système de réduction des mouvements.

La transition attend une fenêtre de jeu visible, suffisamment grande et stable, sans boîte modale ni blocage détecté ; pour Eden, son titre doit aussi identifier un jeu. Elle ne se retire pas à la seule apparition du processus. Le passage au jeu est une demande normale de premier plan, autorisée seulement si l’écran de lancement est encore actif : aucun « toujours au premier plan », ni récupération du focus après Alt+Tab. La disponibilité de la première image jouable reste propre à chaque jeu.

**Échap**, **B / Retour** à la manette ou **Masquer** retirent l’écran sans arrêter le jeu. Après vingt secondes, **Afficher les fenêtres** facilite l’accès à une connexion, une mise à jour ou une question du jeu. Après trois minutes au maximum, la transition se retire même si la sonde native ne répond plus ; le lancement et le suivi de session continuent. Un échec de lancement réaffiche AppJeux. Les actions secondaires, comme Configurer, ne déclenchent pas cette transition.

## Catalogue Nintendo Switch et IGDB

Dans Découvrir, les onglets PC et Nintendo Switch ont chacun leurs filtres, leur recherche et leur tri mémorisés. L’onglet Switch donne accès au catalogue NX Archive, avec les filtres Grandes licences, Nintendo, LEGO, Mario, Zelda et Pokémon, ainsi qu’un filtre Exclusivités Switch confirmé par les plateformes IGDB. Le tri Grandes licences en premier privilégie une sélection de séries connues ; il ne correspond pas à la taille des fichiers. Les prix, promotions et alertes commerciales ont été retirés de l’interface et du mode manette ; les anciennes données de prix sont supprimées du cache au chargement.

L’onglet PC propose aussi **Grandes licences**, **AAA** et le tri **Grandes licences en premier**. Le premier filtre regroupe les séries connues (GTA, Assassin’s Creed, LEGO, Minecraft, Hollow Knight…), le second une sélection éditoriale de grandes productions (Cyberpunk 2077, Elden Ring, Call of Duty…). Une licence connue ne rend pas tous ses jeux AAA : les productions indépendantes populaires et les petits jeux dérivés restent distincts. Cette sélection est maintenue dans `src/shared/discoverFilters.ts`, à partir des titres du catalogue et des noms résolus ; elle ne dépend ni d’une clé API, ni du prix, ni du poids des fichiers. Le menu **Filtres › Licence** permet de choisir une série PC précise, en combinaison avec le genre et les filtres rapides. Les critères PC et Switch restent indépendants.

Avec les clés IGDB enregistrées dans Paramètres › Clés API, les titres, jaquettes verticales, images de fond, descriptions, captures et bandes-annonces sont enrichis progressivement. La recherche est limitée à Nintendo Switch ; les liens de téléchargement gardent leur identité NX Archive, même si le titre IGDB diffère.

Le cache `nxarchive-igdb.json` du dossier de données est conservé entre les lancements et actualisé après sept jours. Une fiche ouverte est enrichie à la demande. Sans clé ou sans correspondance, les informations NX restent disponibles ; une erreur réseau conserve les métadonnées déjà obtenues. Les textes IGDB sont affichés dans leur langue d’origine.

Avec la clé SteamGridDB de Paramètres › Clés API, les fiches et cartes Switch privilégient les jaquettes verticales, fonds et logos de SteamGridDB, avec IGDB en secours. SteamGridDB peut être utilisé sans clé IGDB. Le cache précédent est réévalué automatiquement lors de cette évolution.

La modification manuelle d’une fiche IGDB et des visuels SteamGridDB est réservée aux jeux présents dans la Bibliothèque, dans **Réglages › Fiche et visuels**. Découvrir sert à parcourir les fiches et télécharger les jeux, sans onglet d’édition. Les anciens choix manuels du catalogue restent conservés.

La présentation Switch est mise en valeur dans un bloc dédié avec introduction, paragraphes et section pour l’histoire lorsqu’IGDB la fournit. Si IGDB identifie aussi la version Steam, la fiche ouverte récupère à la demande la description française Steam mise en forme et nettoyée ; elle est conservée sept jours dans le cache. Pour les exclusivités, le texte IGDB est structuré sans en changer le contenu. Les informations techniques NX (firmware, identifiant de titre…) ne servent plus de description.

Les bandes-annonces YouTube référencées par IGDB se lisent dans l’onglet Médias, avec un bouton pour ouvrir YouTube si la vidéo ne permet pas la lecture intégrée. Pour un jeu également sur Steam, l’identifiant Steam confirmé par IGDB permet de récupérer les bandes-annonces HLS et la vidéo de fond ; ces vidéos sont signalées comme provenant de la version PC. Les exclusivités Switch ne reçoivent pas les médias d’un autre jeu PC.

## Téléchargements

Les boutons PC de Découvrir utilisent `liens_extraits_clean.json`, intégré à la construction de l’application. Les liens directs et les fichiers MEGA (liens de fichier ou de dossier) sont pris en charge. Le dossier PC est choisi une seule fois et peut être changé dans Téléchargements ou Paramètres. Un sous-dossier est créé par jeu PC et le dossier choisi est aussi enregistré comme Dossier de bibliothèque. Les fichiers déjà téléchargés restent à leur emplacement si ce réglage change.

Les téléchargements NX Archive utilisent le premier dossier Nintendo Switch configuré dans Paramètres › Émulation (sur cette installation : `C:\Emulation\Switch\Games`). Un NSP/XCI autonome est enregistré directement dans ce dossier pour être visible par Eden ; une archive est extraite dans un sous-dossier portant le nom du jeu, puis supprimée après succès. En l’absence de dossier Switch, le premier téléchargement demande de choisir celui utilisé avec Eden. Les jeux de base sont ajoutés à la Bibliothèque après validation ; les mises à jour et DLC restent à installer dans Eden. Le dossier des téléchargements PC reste indépendant.

À la fin du téléchargement, les archives ZIP, RAR, 7z ou TAR sont extraites dans un dossier temporaire, puis les fichiers sont placés directement dans le dossier du jeu : par exemple `D:\STG Games\Abzu\AbzuGame.exe`, sans dossier `contenu` ni enveloppe supplémentaire portant le nom de l’archive. Les sous-dossiers techniques (`bin`, `Engine`, `Content`…) sont conservés. Aucun fichier existant n’est remplacé en cas de collision. Un Scan ciblé ajoute ensuite le jeu à la Bibliothèque avec sa Fiche recherchée en arrière-plan.

Pour les RAR, AppJeux utilise automatiquement `UnRAR.exe` si WinRAR est installé dans un dossier standard ; sinon, comme pour les autres formats, il utilise le `tar.exe` de Windows. Certains grands dictionnaires RAR demandent WinRAR. Pour les archives découpées en plusieurs parties RAR, le traitement attend les parties présentes dans le catalogue dans le même dossier. Les variantes, chapitres et DLC sont traités séparément. Les archives protégées par mot de passe ou non prises en charge demandent une extraction manuelle.

Après extraction et Scan réussis, l’archive téléchargée et toutes ses parties sont supprimées. En cas d’échec, elles sont conservées. « Ouvrir le dossier du jeu » remplace alors « Afficher le fichier ». Le cache d’extraction permet de retraiter le jeu même après suppression de l’archive et conserve le rapport VirusTotal précédent. Les anciennes extractions dans `contenu` sont remises à plat lors du retraitement, en actualisant les chemins du jeu sans perdre sa fiche ni son historique. Si le contenu ne contient qu’un installateur, il faut installer le jeu puis ajouter son Dossier d’installation ; les installateurs ne sont jamais exécutés automatiquement.

L’onglet Téléchargements et la Fiche affichent la progression, le volume transféré, la taille totale, le débit et le temps restant estimé, avec Pause, Reprendre, Arrêter et Afficher le fichier. L’historique est conservé dans `telechargements.json` dans le dossier de données. Fermer la fenêtre pendant un transfert garde AppJeux dans la zone de notification ; Quitter arrête les transferts. Après avoir quitté, les transferts interrompus doivent être relancés.

**Relancer** redémarre un transfert arrêté ou non reprenable depuis sa source d’origine, en attendant la fin de l’arrêt et du nettoyage de son ancien morceau. **Effacer l’historique**, disponible sur bureau et à la manette, retire les lignes inactives après confirmation sans supprimer les fichiers ni les jeux installés. Les transferts reprenables, les traitements actifs et les archives en attente d’autres parties sont conservés.

La fiche d’un jeu garde une seule action principale **Télécharger**. Le poids apparaît dans la ligne de statistiques avec la sortie, la note IGDB et les genres. Pendant un transfert, une barre compacte apparaît directement dans la fiche, avec progression, débit et commandes de pause, reprise et arrêt. **Voir le téléchargement** ramène à cette barre ; le bouton **Détails** ouvre le suivi central dans Téléchargements. Le suivi reste disponible pendant le chargement des métadonnées. Si plusieurs fichiers sont proposés, le bouton principal ouvre le choix des fichiers. La grille Switch utilise des jaquettes plus compactes, rognées dans leur cadre arrondi, sans texte de destination ni compteur de jeux supplémentaire au-dessus des filtres.

GoFile : lorsqu’un lien renvoie d’abord une page HTML, AppJeux charge le site normal dans sa propre session de navigation puis réessaie le téléchargement (trois tentatives maximum). Les cookies de Chrome ne sont pas importés, et aucune API Premium n’est utilisée. Si une intervention sur le site est nécessaire, une fenêtre GoFile s’ouvre ; le téléchargement du fichier choisi rejoint ensuite le suivi d’AppJeux. Arrêter annule également la préparation. Les liens du catalogue sont conservés : une redirection HTML n’est pas considérée à elle seule comme la preuve d’un lien expiré.

Les pages HTML et réponses d’erreur ne sont jamais enregistrées comme des archives. Les quotas MEGA restent applicables. La reprise des liens directs dépend du serveur. Les fichiers téléchargés ne sont ni exécutés ni installés automatiquement.

### VirusTotal

Dans **Paramètres → VirusTotal**, enregistrer sa propre [clé API VirusTotal](https://www.virustotal.com/gui/my-apikey). La clé est chiffrée avec le stockage sécurisé Windows dans `virustotal-key.bin` ; elle n’est pas incluse dans les paramètres JSON ni renvoyée à l’interface. Sans clé, le module reste inactif et le comportement d’extraction habituel est conservé.

Avec une clé et la vérification automatique activée, chaque archive est lue en flux pour calculer son SHA-256, puis le rapport existant est recherché avant extraction. Les archives signalées, inconnues ou non vérifiées (erreur réseau, quota, absence de résultat exploitable) restent en attente. Toutes les parties d’une archive doivent être vérifiées. Les téléchargements et les pages de jeu proposent aussi une vérification manuelle, les détections par moteur, la date d’analyse et le lien vers le rapport. Une extraction malgré l’avertissement demande une confirmation explicite.

Une recherche transmet seulement l’empreinte. Le bouton **Envoyer l’archive pour analyse…** transmet son contenu uniquement après confirmation : VirusTotal peut le partager avec ses partenaires et utilisateurs autorisés. Cet envoi est limité à 650 Mo ; au-delà, seule la recherche d’un rapport existant est possible. Après envoi, **Actualiser l’analyse** permet de récupérer le verdict. L’[API publique](https://docs.virustotal.com/reference/public-vs-premium-api) est gratuite pour un usage personnel non commercial et limitée à 4 requêtes/minute et 500/jour ; AppJeux espace les requêtes et affiche les dépassements de quota.

Un résultat sans détection ne garantit pas l’absence de virus et une analyse d’archive peut ne pas couvrir tous ses fichiers internes. Le SHA-256 identifie les octets téléchargés ; sans empreinte de référence publiée par l’éditeur, il ne prouve pas leur authenticité. Le contrôle d’intégrité de décompression (CRC selon le format) est effectué lors de l’extraction ; une erreur empêche l’ajout automatique à la bibliothèque.

## Interface en mode manette

L’accueil propose une rangée **Nintendo Switch** pour les jeux Switch de la Bibliothèque. La barre supérieure garde Accueil, Bibliothèque et Découvrir en texte ; Téléchargements, Statistiques et Options utilisent des icônes avec libellés accessibles. Les onglets restent parcourables avec LB / RB et à la souris.

**Options** ouvre une grille de catégories : Manette, Vibrations et DualSense, Audio, Affichage et Démarrage. Les directions choisissent une catégorie et A l’ouvre ; B revient à sa catégorie, en conservant la dernière ligne sélectionnée. Les réglages et diagnostics existants sont conservés, ainsi que l’activation de l’animation de lancement.

Dans **Téléchargements**, A propose Pause, Reprendre ou Relancer selon l’état de la ligne ; X arrête après un second appui et Y propose d’effacer l’historique. Les commandes en attente sont protégées contre les doubles appuis, la sélection reste attachée à son transfert et les boutons restent accessibles à la souris.

Dans **Statistiques**, X ou A ouvre les chiffres du jeu sélectionné, sans le lancer ni modifier ses favoris. Le détail montre le temps total, les sessions enregistrées, la moyenne, le record, l’activité des quatorze derniers jours et les dernières sessions. Les statistiques par session utilisent les sessions AppJeux, indépendamment du compteur global Steam. B ferme ce détail.

Les grilles et les rangées ne montent que les jaquettes proches de la sélection. Les cartes inchangées sont mémorisées, les fonds attendent une courte stabilisation du curseur et les bandes-annonces sont chargées seulement sur les écrans concernés. Une réponse vidéo tardive d’un ancien jeu ne remplace plus celle du jeu sélectionné.

## Compatibilité manette (DualSense)

Chaque jeu a un **mode de compatibilité manette**, réglable dans sa page (Réglages › Compatibilité manette) ou en mode manette (panneau d’actions Y › Compatibilité manette, ← → pour changer). Le choix est mémorisé par jeu ; sans choix, le mode est automatique.

| Mode | Effet au lancement |
| --- | --- |
| Automatique | Jeu Steam → Steam Input. Jeu annonçant la DualSense sur Steam, ou jouable seulement au clavier → natif. Autre jeu hors Steam → manette Xbox via DS4Windows si disponible (signalé « À confirmer » quand la prise en charge du jeu est inconnue), sinon natif. |
| DualSense native | Rien n’est démarré ; un traducteur déjà ouvert est signalé. |
| Manette Xbox (DS4Windows) | DS4Windows est ouvert (`-m`) s’il était fermé ; AppJeux attend sa manette Xbox virtuelle (15 s au plus), lance le jeu, puis le referme en fin de partie (`-command Shutdown`). Un DS4Windows déjà ouvert est réutilisé et n’est jamais fermé. |
| Steam Input | Seulement pour les jeux lancés par Steam ; sinon repli natif. |

Si un mode est impossible (DS4Windows introuvable, ViGEmBus arrêté, aucune DualSense branchée), le jeu est lancé en mode natif avec un message. Les risques de double entrée sont signalés : masquage HidHide désactivé, DualSense actuelle non masquée (changement de port USB ou Bluetooth), DS4Windows non autorisé dans HidHide, autre manette Xbox virtuelle, autre remappeur (DSX, reWASD, x360ce…), Steam Input actif sur un jeu Steam traduit par DS4Windows.

**Prérequis Windows** (non installés par AppJeux) : [DS4Windows](https://github.com/Ryochan7/DS4Windows) 3.x dans `Program Files\DS4Windows` ou `AppData\(Local|Roaming)\DS4Windows`, le pilote ViGEmBus, et de préférence HidHide avec la DualSense masquée et DS4Windows autorisé (HidHide Configuration Client). Le profil DS4Windows doit émuler une manette Xbox 360.

**Détection** (lecture seule) : périphériques PnP (`VID_054C`, `PID_0CE6` DualSense ou `0DF2` Edge ; USB ou Bluetooth d’après l’identifiant), manettes Xbox virtuelles (rattachées à `ROOT\`), services ViGEmBus et HidHide, `HidHideCLI --cloak-state / --dev-list / --app-list`, processus ouverts. Seul un `DS4Windows.exe` dont le produit est « DS4Windows » est utilisé. AppJeux ne modifie jamais HidHide et n’installe aucun pilote. Le DS4Windows ouvert par AppJeux est noté dans `manette-session.json` pour être refermé au démarrage suivant après un plantage (même PID, même exécutable, même heure de création). Les opérations sont tracées dans Debug › Journal (source « Manette »).

**Limites** : la déconnexion de la manette pendant une partie est gérée par DS4Windows, pas par AppJeux ; un DS4Windows ouvert pendant une partie lancée par AppJeux est refermé avec elle ; le mode automatique repose sur les catégories Steam du jeu.

```sh
npx vitest run src/main/controllerCompat.test.ts                 # résolution des modes, conflits, nettoyage
$env:APPJEUX_TEST_DS4 = '1'; npx vitest run src/main/controllerCompat.manual.test.ts   # essai réel (DualSense branchée, DS4Windows fermé)
```

Essais manuels conseillés : DualSense en USB puis en Bluetooth ; un jeu Steam ; un jeu hors Steam en mode Manette Xbox ; DS4Windows déjà ouvert avant le lancement ; un autre remappeur ouvert ; débrancher puis rebrancher la manette en cours de partie ; retour au mode manette en fin de partie.

## Temps de jeu, statuts et sauvegardes

La Bibliothèque garde une barre principale avec recherche, Tous / PC / Nintendo Switch, Filtres et tri. Le bouton **Ajouter** propose un jeu PC ou un jeu émulé. Le menu d’affichage regroupe Grille, Liste et Bannières ; le menu **…** contient Sélectionner, Au hasard, Rescanner et Gérer les dossiers. Le poids total et le nombre de dossiers se consultent dans Stockage et Paramètres.

Les jaquettes utilisent une pastille graphique PC ou Nintendo Switch, sans lettres de boutique ni liseré de temps de jeu. Le temps joué reste affiché sous les jeux concernés ; les cartes sans session n’ajoutent plus « Jamais joué ». Les rappels de plateforme sous les cartes de Découvrir et les répétitions de date et de genres dans la fiche sont retirés.

Les filtres de la Bibliothèque sont rangés dans des sections repliables : genres et styles, collections, statut et notes, favoris et disponibilité, puis autres critères. Les filtres actifs apparaissent en pastilles supprimables. Effacer ces filtres conserve le système PC/Switch choisi dans la barre principale. Les actions de gestion des collections et la création d’une collection automatique restent dans le menu **…**.

- **Temps de jeu** : la mise en veille du PC n'est jamais comptée (la partie s'arrête à la veille et reprend au réveil). Les parties de moins d'une minute sont ignorées et l'inactivité peut être exclue (Paramètres › Général › Temps de jeu). Avec une clé Steam, le temps relevé par Steam sert de total pour un jeu Steam s'il est plus grand.
- **Statut et note** : chaque jeu a un statut (À jouer, En cours, Terminé, 100 %, Abandonné ; déduit du temps de jeu tant qu'il n'est pas choisi) et une note sur 5, utilisés par les filtres, le tri, « À finir » et la loterie.
- **Collections automatiques** : depuis des filtres de la Bibliothèque, le menu **… › Créer une collection automatique** enregistre une collection qui se remplit seule.
- **Sauvegardes** : la version précédente de `bibliotheque.json` est gardée à chaque enregistrement (`bibliotheque.precedente.json`), et une copie par jour dans `sauvegardes` (7 gardées). Si le fichier est illisible au démarrage, la copie lisible la plus récente est reprise et un popup le signale. Paramètres › Général › Sauvegardes : exporter ou importer toute la bibliothèque.
- **Liste de souhaits** : le cœur d’un jeu PC dans Découvrir permet de le retrouver dans une liste personnelle, sans suivi de prix ni notification commerciale.

## Debug

**Paramètres › Développeur › Ouvrir** donne accès à l’espace **Debug**, en cinq vues : vue d’ensemble, Données / SQL, Images, Réseau et Journal. Le diagnostic est disponible dans l’application installée comme en développement ; il ne requiert pas d’ouvrir les DevTools.

L’explorateur présente 14 tables : jeux, fiches, collections, jeux_collections, sessions, candidats, telechargements, catalogue, fichiers_catalogue, decouvrir, parametres, images, reseau et journal. Il propose recherche globale, filtres par colonne, comparaison numérique, valeurs vides, tri, pagination, détail JSON et exports CSV/JSON. Les paramètres sensibles sont masqués avant de quitter le processus principal.

La console SQL accepte SELECT et WITH, jointures, agrégations et fonctions JSON SQLite. Elle utilise une copie en mémoire de l’état courant des fichiers JSON, dans un processus Node séparé ; elle ne modifie pas les données d’AppJeux. Chaque requête est limitée à 500 lignes, 2 Mo de résultats et 5 secondes. Les écritures, extensions et accès à des fichiers par SQL sont refusés. Le moteur est fourni par Node/Electron, sans dépendance SQLite supplémentaire. La table se relit avec **Relire les données** ; le résultat indique l’heure de son instantané.

L’inspecteur d’images recense les références des fiches et de Découvrir ainsi que les fichiers du cache. Il distingue les images présentes, manquantes, distantes et non référencées, avec aperçu sur fond transparent, dimensions décodées, poids, rôle, chemin et lien vers la fiche. Les images distantes ne sont chargées que sur demande. L’inventaire est borné à 5 000 références et réactualisé au plus toutes les 15 secondes ; **Actualiser** force sa relecture. Aucun nettoyage du cache n’est effectué depuis ce panneau.

Le réseau observe les appels fetch des API et des images, les requêtes Chromium (dont GoFile) et celles des bibliothèques utilisant le fetch natif (dont MEGA). Il montre URL, méthode, statut, durée, source, type, en-têtes, cache et erreurs. Les petits JSON disposent d’un aperçu borné ; les binaires et formulaires ne sont pas copiés. Les clés, jetons, cookies et fragments des URL MEGA sont masqués avant stockage dans le journal. Pour fetch, la durée mesure la réception des en-têtes ; la taille affichée est celle annoncée par le serveur. Ce panneau concerne uniquement l’activité de cette instance d’AppJeux.

Le Journal regroupe les opérations IPC, les erreurs et les consoles des processus principal et interface ; les appels de rafraîchissement répétitifs et le panneau Debug lui-même sont exclus. Les 1 000 dernières requêtes et 500 derniers événements restent en mémoire jusqu’à la fermeture. La capture peut être suspendue, reprise ou vidée et l’actualisation de l’affichage peut être arrêtée séparément. Les exports sont écrits uniquement à l’emplacement choisi dans la boîte d’enregistrement.

## Organisation

- `src/main/` — processus Electron : bibliothèque et Scan (`library.ts`), sources des Fiches Steam / IGDB / SteamGridDB (`sources.ts`), cache d'images (`images.ts`), lancement et suivi des Sessions de jeu (`launcher.ts`), infos Windows via PowerShell (`windows.ts`).
- `src/renderer/` — interface React (pages Accueil, Bibliothèque, Fiche, À valider, Paramètres).
- `src/shared/types.ts` — types partagés.
- `prototype/` — maquette jetable et sources du design (pas utilisés par l'appli).

Choix techniques : Electron plutôt que Tauri (pas de chaîne de compilation C++/Rust sur le PC), donc aucun module natif ; la bibliothèque est un fichier JSON et les processus sont lus via PowerShell.

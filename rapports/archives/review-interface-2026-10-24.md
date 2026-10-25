# Review de l'interface d'AppJeux

Version relue : 0.8.23. Relecture de l'interface (pages, composants, `styles.css`, mode manette) à la recherche de
bugs visuels et d'ergonomie. Aucun build, aucune modification du code. Vérification TypeScript sans erreur,
185 tests réussis, 4 ignorés.

L'appli n'a pas été lancée : les points marqués **Confirmé** se déduisent sans ambiguïté du code (ou d'un essai
isolé) ; les points **Probable** dépendent de la taille de la fenêtre ou des données et sont à vérifier à l'écran.

## Résumé

| # | Gravité | Problème | État |
| --- | --- | --- | --- |
| 1 | Élevée | Vue Liste : chaque action du clic droit ouvre aussi la Fiche du jeu | Confirmé |
| 2 | Élevée | « X est lancé » s'affiche même quand le lancement échoue | Confirmé |
| 3 | Élevée | Mode manette : la sélection saute sur un autre jeu après « Retirer des favoris » | Confirmé |
| 4 | Moyenne | Recherche du haut : une entrée d'historique par lettre tapée, Échap n'efface pas le filtre | Confirmé |
| 5 | Moyenne | Fiche : bande-annonce et présentation d'un autre jeu après une navigation rapide | Confirmé |
| 6 | Moyenne | Menus « Collection » et « Actions secondaires » coupés en haut de la bannière | Probable |
| 7 | Moyenne | En-tête de la vue Liste qui ne reste jamais collé en haut | Confirmé |
| 8 | Moyenne | Bandeau de mise à jour qui recouvre la barre A–Z, la recherche des Paramètres et le panneau de la Fiche | Confirmé |
| 9 | Moyenne | Réglages du jeu : champs qui ne se mettent pas à jour, risque d'écraser le nouveau nom | Confirmé |
| 10 | Moyenne | Fenêtre des filtres qui dépasse à droite sur une fenêtre de moins de ~1 330 px | Probable |
| 11 | Moyenne | Mode manette : le panneau d'actions cache la pastille « jeu en cours » | Probable |
| 12 | Moyenne | « Installer et redémarrer » coupe les téléchargements et extractions sans prévenir | Confirmé |
| 13 | Faible | Temps restant affiché « 1 h 60 min » | Confirmé |
| 14 | Faible | Espace disque libre jamais actualisé pendant la session | Confirmé |
| 15 | Faible | Accents cassés dans les noms et chemins des jeux EA, Battle.net, GOG, Ubisoft | Confirmé (essai) |
| 16 | Faible | Session fantôme : un jeu qui ne démarre pas reçoit du temps de jeu | Confirmé |
| 17 | Faible | Petites incohérences (retour, défilement, « Jamais lancés », messages longs, survol des rangées) | Confirmé / Probable |

## Détail

### 1. Vue Liste : le menu du clic droit ouvre aussi la Fiche

`src/renderer/src/components/LibraryViews.tsx:99` — la ligne de la liste ouvre la Fiche au clic, et le menu du clic
droit (`GameMenu`) est rendu à l'intérieur de cette ligne. Même rendu dans `document.body` par `createPortal`, un
clic dans le menu remonte jusqu'au `onClick` de la ligne (les événements React suivent l'arbre des composants, pas
le DOM).

Conséquence : en vue Liste, « Ajouter aux favoris », « Ouvrir le dossier », « Désinstaller… » et même l'ouverture du
sous-menu « Collections » font aussi changer de page vers la Fiche. Cocher une collection devient impossible.
La grille et les bannières ne sont pas touchées (leur conteneur n'a pas de `onClick`).

Correction possible : `onClick={(e) => e.stopPropagation()}` sur la racine `.ctx-menu`, ou ne naviguer que si
`e.currentTarget.contains(e.target)`.

### 2. « X est lancé » même en cas d'échec

`src/renderer/src/components/common.tsx:150-153` et `src/renderer/src/components/GameMenu.tsx:68` — `run()` renvoie
`undefined` après avoir affiché l'erreur, mais le message de succès est affiché sans vérifier le résultat. Un
exécutable introuvable affiche à la fois « Exécutable introuvable… » et « Jeu est lancé ».

Correction : faire renvoyer une valeur à `launch` (ou passer le message de succès à `run`, comme le fait déjà le mode
manette, `BigPicture.tsx:312`).

### 3. Mode manette : la sélection change de jeu toute seule

`src/renderer/src/pages/BigPicture.tsx:259-268` — le jeu sélectionné est retrouvé par sa position (`row`, `homeCol`,
`libIndex`) dans des listes recalculées à chaque changement. Retirer un jeu des Favoris depuis la rangée « Favoris »
(ou avec le filtre Favoris de la Bibliothèque) le fait sortir de la liste : la Fiche complète ou le panneau
d'actions ouverts affichent alors le jeu suivant, ou une autre rangée si « Favoris » devient vide. Même effet dans
« Jamais lancés » à la fin d'une première partie, et quand une rangée apparaît (premier favori, nouvelle
collection) : les rangées suivantes se décalent sous la sélection.

Correction : mémoriser l'identifiant du jeu sélectionné et recalculer la position à partir de lui.

### 4. Recherche de la barre du haut

`src/renderer/src/components/Chrome.tsx:44-48`
- Chaque lettre tapée appelle `go()`, qui ajoute une page à l'historique : après avoir tapé « hollow », il faut
  appuyer 6 fois sur Précédent pour revenir.
- Échap vide le champ mais pas la recherche de la Bibliothèque : la liste reste filtrée sous un champ vide.
- En revenant (Précédent) sur une Bibliothèque filtrée, le champ du haut est vide alors que le filtre est actif.

Correction : remplacer la page courante au lieu d'en ajouter une quand on est déjà sur la Bibliothèque, et appeler
`go({ page: 'library', query: '' })` sur Échap.

### 5. Fiche : contenu d'un autre jeu après une navigation rapide

`src/renderer/src/pages/GamePage.tsx:53-56` et `:215-218` (même schéma dans `BigPicture.tsx:1423-1426`) — `GamePage`
n'est pas recréée quand l'identifiant change (pas de `key` dans `App.tsx:87`). Les réponses de `gameTrailers` et
`gameDescription` ne sont pas annulées : si la réponse du jeu précédent arrive après celle du nouveau (Steam lent,
retour rapide avec Précédent, recherche), la bannière lit la bande-annonce de l'ancien jeu et la Présentation
affiche son texte.

Correction : un drapeau `let alive = true` dans l'effet (comme dans `BigPicture.tsx:341`), ou `key={route.id}` sur
`GamePage`.

### 6. Menus coupés en haut de la bannière de la Fiche

`src/renderer/src/components/CollectionMenu.tsx:40`, `GamePage.tsx:141`, `styles.css:573` (`.menu`, ouvert vers le
haut) et `styles.css:567` (`.fiche-hero { overflow: hidden }`). La bannière ne laisse au-dessus des boutons que la
marge de 88 px et la hauteur du logo. Pour un jeu sans image de logo (titre en texte), à peine 150 px restent
visibles : au-delà de 2 ou 3 collections, ou avec deux Actions secondaires, le haut du menu est coupé et inaccessible.
La liste n'a ni hauteur maximale ni défilement.

Correction : `max-height` et `overflow-y: auto` sur `.menu`, ou ouverture vers le bas, ou rendu dans un portail.

### 7. En-tête de la vue Liste jamais collé

`styles.css:496` met `.lib-head` en `position: sticky`, mais son parent `.lib-list` (`styles.css:492`) a
`overflow: hidden`. Un parent en `overflow: hidden` devient la zone de référence du `sticky` ; comme il ne défile
pas, l'en-tête part avec la liste. Les colonnes et les tris disparaissent dès qu'on descend.

Correction : `overflow: clip` à la place de `overflow: hidden` sur `.lib-list` (garde les coins arrondis).

### 8. Le bandeau de mise à jour recouvre les éléments collants

`styles.css:849` — `.update-banner` est collé à `top: 0` (z-index 20) dans `.main`. Les autres éléments collants de
`.main` se collent au même endroit, sous lui : la barre A–Z (`styles.css:487`, `top: 12px`), la recherche des
Paramètres (`styles.css:1092`), le menu des Paramètres (`styles.css:610`) et l'encadré de la Présentation
(`.aside`, `top: 16px`). Tant qu'une mise à jour est proposée, leur haut reste caché sous le bandeau.

Correction : ne pas coller le bandeau, ou décaler les autres d'une variable `--sticky-top` égale à sa hauteur.

### 9. Réglages du jeu qui ne se rafraîchissent pas

`src/renderer/src/pages/GamePage.tsx:435` (et `:374`, `:378`, `:393`) — les champs utilisent `defaultValue` sans
`key`. Après « Changer la Fiche associée », « Nom affiché » montre encore l'ancien titre. Passer simplement dans le
champ (Tab, clic) puis en sortir enregistre l'ancien titre comme nom personnalisé, ce qui masque le titre de la
nouvelle Fiche. Vider le champ laisse aussi un champ vide alors que le titre de la Fiche s'affiche partout ailleurs.

Correction : `key={displayName(g)}` (et l'équivalent pour les autres champs) ou des champs contrôlés.

### 10. Fenêtre des filtres qui dépasse à droite

`styles.css:1200` — `.filters-pop` fait `min(620px, 86vw)` et part du bord gauche du bouton Filtres. Le bouton est
placé après le champ de recherche (jusqu'à 380 px) : sous ~1 330 px de largeur de fenêtre, la fenêtre dépasse le
bord droit et fait apparaître une barre de défilement horizontale dans la page.

Correction : `right: 0` quand la place manque, ou `max-width: calc(100vw - <position du bouton>)`.

### 11. Mode manette : pastille « jeu en cours » cachée

`styles.css:1127` place `.bp-running` à `top: var(--top-h)`, à droite. Le panneau d'actions (bouton Y,
`.bp-details`) commence à `top: calc(var(--top-h) + 12px)`, même bord droit et z-index supérieur : pendant une
partie, ouvrir le panneau recouvre la moitié basse de la pastille (nom du jeu et chronomètre).

Correction : faire commencer le panneau sous la pastille quand un jeu tourne, ou masquer la pastille quand le
panneau est ouvert.

### 12. Mise à jour qui coupe les téléchargements sans prévenir

`src/renderer/src/components/UpdateBanner.tsx:28` désactive le bouton seulement pendant une partie. Pendant un
téléchargement, une vérification VirusTotal ou une extraction, « Installer et redémarrer » quitte l'appli
(`src/main/index.ts:494`) : le transfert est perdu (les transferts MEGA ne reprennent pas) et l'extraction est
interrompue.

Correction : demander confirmation si `downloads.hasActive()`, comme pour la fermeture de la fenêtre.

### 13. « 1 h 60 min » restantes

`src/renderer/src/components/Downloads.tsx:10` — les minutes sont arrondies au supérieur après avoir pris les heures
entières : 7 170 s donnent « 1 h 60 min ». Même arrondi pour « 60 s ».

Correction : arrondir d'abord le total en minutes, puis découper en heures et minutes.

### 14. Espace disque figé

`src/main/windows.ts:72` garde le matériel en cache pour toute la session. La barre « Disque D: · X Go libres »
(`Chrome.tsx:152`) et la page Stockage ne changent pas après un téléchargement, une extraction ou une
désinstallation, jusqu'au redémarrage d'AppJeux.

Correction : relire seulement l'espace libre des disques (rapide) à l'ouverture de Stockage et après chaque
extraction ou désinstallation.

### 15. Accents cassés dans les jeux détectés par le Registre

`src/main/platforms.ts:27` — la sortie de `reg.exe` est lue en UTF-8, alors que Windows l'écrit dans la page de
code de la console. Essai sur ce PC : 26 lignes cassées, par exemple « Contr�le d'int�grit� du PC Windows » et
« Launcher personnel qui centralise les jeux install�s ». Effets visibles :
- les noms de jeux EA, Battle.net, GOG et Ubisoft avec accents ou « ™ » s'affichent avec des « � » ;
- un jeu installé dans un dossier avec accent (« D:\Jeux vidéo\… ») n'est pas détecté du tout, car son chemin
  n'existe pas une fois cassé.

Correction : lire les clés avec PowerShell (`Get-ItemProperty`, sortie UTF-8 déjà configurée dans `windows.ts`), ou
décoder la sortie de `reg.exe` avec la bonne page de code.

### 16. Session fantôme

`src/main/launcher.ts:87-91` — si aucun programme du jeu n'est vu pendant le délai de grâce (le jeu plante au
démarrage, l'UAC est refusé, un jeu Steam se lance depuis un autre dossier), la Session se termine quand même avec
la durée écoulée : environ 40 s, ou environ 3 min pour un jeu de Plateforme. Le jeu quitte « Jamais lancés »,
remonte en tête de « Reprendre » et affiche du temps de jeu alors qu'il n'a pas tourné.

Correction : ne rien enregistrer si `seen` est resté faux, et prévenir l'utilisateur (« Le jeu ne semble pas avoir
démarré »).

### 17. Petites incohérences

- **Retour depuis la Fiche** (`GamePage.tsx:107`) : le bouton « Bibliothèque » ouvre toujours la Bibliothèque
  complète, en perdant la Collection ou la recherche d'où l'on venait. `back()` serait plus naturel quand la page
  précédente est une Bibliothèque.
- **Défilement** (`lib/app.tsx:93-98`) : Précédent ne restaure pas la position de la liste ; on revient où la Fiche
  était défilée.
- **« Jamais lancés »** : le mode manette (`BigPicture.tsx:188`) y met les jeux introuvables, l'Accueil
  (`Home.tsx:19`) les exclut.
- **Messages longs** (`styles.css:857`) : `.toast` n'a pas de `overflow-wrap: anywhere` ; un chemin Windows sans
  espace (erreur « Exécutable introuvable : … ») peut dépasser de la bulle. Probable.
- **Survol dans les rangées de l'Accueil** (`.strip`) : le défilement horizontal coupe aussi le haut (le contour
  d'accent de 2 px et l'ombre de la jaquette soulevée sont rognés de 2 à 3 px). Probable.

## Autres défauts de fonctionnement repérés au passage

| Problème | Conséquence | Fichier |
| --- | --- | --- |
| `spawn` du désinstalleur et de l'installateur de mise à jour sans gestion de l'événement `error` | Un désinstalleur qui exige les droits administrateur (cas courant des `unins000.exe`) peut faire planter le processus principal | `src/main/index.ts:476`, `src/main/updater.ts:57` |
| Le suivi de Session peut finir deux fois | Si la liste des programmes met plus de 5 s (repli PowerShell sur un PC chargé), deux tours se chevauchent et appellent `onEnd` deux fois : Session et temps de jeu comptés en double | `src/main/launcher.ts:57`, `:88-90` |
| `unrar lt` limité à 32 Mo de sortie | Une très grosse archive (plusieurs dizaines de milliers de fichiers) échoue avec « Extraction impossible » | `src/main/downloadImport.ts:31`, `:157` |

## Corrections réalisées le 24/10/2026

Sans build. Vérification TypeScript sans erreur, 187 tests réussis (2 nouveaux dans `src/main/launcher.test.ts`),
4 ignorés.

| # | Correction | Fichiers |
| --- | --- | --- |
| 1 | Les clics, Entrée et clic droit dans le menu ne remontent plus jusqu'à la ligne de la liste | `components/GameMenu.tsx` |
| 2 | « est lancé » passé comme message de succès de `run` : affiché seulement si le lancement réussit | `components/common.tsx`, `components/GameMenu.tsx` |
| 3 | Fiche complète et panneau d'actions restent sur leur jeu ; la sélection suit sa rangée quand une autre apparaît ou disparaît | `pages/BigPicture.tsx` |
| 4 | La frappe remplace l'entrée d'historique de la recherche au lieu d'en ajouter une par lettre ; Échap efface aussi le filtre ; le champ suit la page après Précédent | `lib/app.tsx` (`go(r, { replace })`), `components/Chrome.tsx` |
| 5 | Réponses de bandes-annonces et de présentation ignorées si le jeu a changé entre-temps | `pages/GamePage.tsx`, `pages/BigPicture.tsx` |
| 7 | `.lib-list` en `overflow: clip` : l'en-tête de la liste reste en haut | `styles.css` |
| 8 | Le bandeau de mise à jour n'est plus collé en haut | `styles.css` |
| 9 | Champs des Réglages remis à jour quand la valeur change ailleurs ; rien n'est enregistré si la valeur n'a pas changé | `pages/GamePage.tsx` |
| 12 | Confirmation avant d'installer une mise à jour pendant un téléchargement ou une extraction ; AppJeux ne quitte qu'une fois l'installateur démarré | `main/index.ts`, `main/updater.ts` |
| 13 | Temps restant arrondi une seule fois (« 2 h », « 1 h 5 min ») | `components/Downloads.tsx` |
| 15 | `reg query` lancé en page de code UTF-8 : accents corrects (essai : 0 ligne cassée au lieu de 26) | `main/platforms.ts` |
| 16 | Jeu jamais vu en cours d'exécution : aucune Session enregistrée, message à la place du bilan | `main/launcher.ts`, `main/index.ts` |
| — | Suivi de Session : un seul tour à la fois, plus de double fin | `main/launcher.ts` |
| — | Désinstalleur : erreur de lancement gérée, repli sur le Shell de Windows (demande d'élévation) | `main/index.ts` |

Restent à faire : 6, 10, 11 (à vérifier à l'écran d'abord), 14, 17 et la limite de sortie de `unrar lt`.

## Liserés clairs (24/10/2026)

Méthode : appli lancée en mode développement sur une copie des données (`APPJEUX_DATA`), puis analyse des styles
calculés de chaque élément visible (bordures, contours et anneaux nets plus clairs que le fond), page par page :
Accueil, Bibliothèque, Découvrir, Téléchargements, Paramètres, Fiche et mode manette.

Trouvés avant correction :
- **Mode bureau** : bordure gris clair `#666c7c` (`--control-line`) autour de la recherche du haut, de la recherche
  de la Bibliothèque et de Découvrir, de la recherche des Paramètres, de tous les champs de saisie et des
  interrupteurs éteints.
- **Mode manette** : anneau blanc `#ebebeb` de 4 px autour de la jaquette sélectionnée, bordure blanche sur la
  ligne choisie (actions, options, menu rapide, filtres, captures, statistiques).
- Ailleurs : contour lavande clair au focus clavier et sous l'onglet actif de la Fiche ; bord blanc des pastilles
  de couleur sélectionnées (Apparence, teinte des jaquettes) ; anneau blanc des pastilles de teinte ; bord du bouton
  Fermer de la galerie ; cercles clairs des boutons ✕ ○ △ □ et de l'écran de test de la manette.

Corrigé dans `styles.css` (copie de l'ancien fichier conservée hors du projet) :
- `--control-line` passe à `#2c3244`, une ligne sombre de la famille des autres bordures. Les champs restent repérés par
  leur fond, et leur bordure prend la couleur d'accent au focus.
- Sélection du mode manette, focus clavier, onglet actif et pastilles choisies : couleur d'accent à la place du
  blanc ou du lavande clair.
- Bordures décoratives blanches remplacées par `--line2`, ou supprimées (bouton Fermer de la galerie).

Après correction, l'analyse ne trouve plus aucun trait clair (hors couleur d'accent) sur les pages contrôlées.
Restent volontairement clairs : les fonds (onglet actif du mode manette, touche choisie du clavier virtuel), qui ne
sont pas des liserés. Le cadre blanc de la jaquette de FIFA 23 fait partie de l'image elle-même.

## Non couvert

Pages Paramètres, Validation, Stockage, Découvrir et Debug relues seulement en surface. Pour confirmer les points
**Probable**, il faut un essai en mode développement avec une copie des données (`APPJEUX_DATA`), aux largeurs
960, 1 100 et 1 280 px.

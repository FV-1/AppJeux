<p align="center">
  <img src="docs/icon.png" alt="AppJeux" width="112">
</p>

<h1 align="center">AppJeux</h1>

<p align="center">
  <strong>Tous tes jeux. Un seul endroit. Même ceux qui n'ont pas de plateforme.</strong><br>
  <sub>Launcher de bureau personnel pour jeux PC et Nintendo Switch (via Eden)</sub>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.9.48-7c5cff?style=flat-square">
  <img alt="Windows" src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=flat-square&logo=windows&logoColor=white">
  <img alt="Electron" src="https://img.shields.io/badge/Electron-44-47848F?style=flat-square&logo=electron&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Vitest" src="https://img.shields.io/badge/tests-Vitest-6E9F18?style=flat-square&logo=vitest&logoColor=white">
</p>

<p align="center">
  <a href="#-aperçu">Aperçu</a> ·
  <a href="#-fonctionnalités">Fonctionnalités</a> ·
  <a href="#-comment-ça-marche">Comment ça marche</a> ·
  <a href="#-démarrer">Démarrer</a> ·
  <a href="docs/GUIDE.md">Guide détaillé</a>
</p>

<p align="center">
  <a href="https://github.com/FV-1/AppJeux/releases/latest"><strong>⬇️ Télécharger la dernière version</strong></a>
</p>

<p align="center">
  <img src="docs/captures/accueil.png" alt="Accueil d'AppJeux" width="900">
</p>

---

## 🎮 Pourquoi AppJeux ?

Steam, Epic, Riot, un `.exe` posé dans `D:\Jeux`, un jeu Switch qui tourne sous Eden… Chaque jeu vit dans son coin. **AppJeux les rassemble dans une seule bibliothèque**, avec de belles fiches, le temps de jeu, des statistiques et une interface pilotable entièrement à la manette.

> 💡 Le vocabulaire du projet (Fiche, Scan, Session, Dossier de bibliothèque…) est défini dans [GLOSSARY.md](GLOSSARY.md).

## 📸 Aperçu

<table>
  <tr>
    <td width="50%"><img src="docs/captures/bibliotheque.png" alt="Bibliothèque"><p align="center"><b>Bibliothèque</b> — grille, liste ou bannières, filtres et collections</p></td>
    <td width="50%"><img src="docs/captures/fiche.png" alt="Fiche d'un jeu"><p align="center"><b>Fiche de jeu</b> — logo, médias, config requise, statut et note</p></td>
  </tr>
  <tr>
    <td><img src="docs/captures/decouvrir-pc.png" alt="Découvrir PC"><p align="center"><b>Découvrir · PC</b> — suggestions, grandes licences, AAA</p></td>
    <td><img src="docs/captures/decouvrir-switch.png" alt="Découvrir Switch"><p align="center"><b>Découvrir · Switch</b> — catalogue enrichi par IGDB et SteamGridDB</p></td>
  </tr>
  <tr>
    <td><img src="docs/captures/statistiques.png" alt="Statistiques"><p align="center"><b>Statistiques</b> — calendrier, mois, « Ton année »</p></td>
    <td><img src="docs/captures/mode-manette.png" alt="Mode manette"><p align="center"><b>Mode manette</b> — thème façon PS5, du canapé</p></td>
  </tr>
</table>

## ✨ Fonctionnalités

| | Fonction | En bref |
| :-: | --- | --- |
| 📚 | **Bibliothèque unifiée** | Scan des dossiers, jeux Steam et hors plateforme, jeux Switch émulés. Grille, liste ou bannières. |
| 🖼️ | **Fiches soignées** | Jaquettes, fonds, logos et vidéos (Steam, IGDB, SteamGridDB), textes en français via Wikipédia. Config requise, sauvegardes et réglages dans un panneau latéral. |
| 🏆 | **Succès** | Avancement et liste des succès des jeux Steam (profil public, sans clé) et des jeux avec émulateur Goldberg / GSE. |
| 🎯 | **Parties de VALORANT** | Carte, agent, score et résultat de tes parties, bilan par carte et par agent, lus dans les journaux du jeu. |
| 🎨 | **Ambiance aux couleurs du jeu** | Fond de l'Accueil et des fiches teinté de la couleur de la jaquette, comme sur PS5. |
| 🔦 | **Mode lampe torche** | Fiche des jeux d'horreur dans le noir : la souris sert de lampe, avec batterie et yeux qui fuient la lumière. |
| 🏙️ | **Ville du disque dur** | Dans les Statistiques, chaque jeu installé est un immeuble 3D haut comme son poids, éclairé si tu y joues. |
| 🚀 | **Lancement en douceur** | Animation plein écran qui attend une vraie fenêtre de jeu stable avant de s'effacer. |
| ⏱️ | **Temps de jeu fiable** | Sessions suivies, veille et inactivité exclues, total Steam repris s'il est plus grand. |
| 📊 | **Statistiques** | Calendrier, heures et jours de jeu, répartition par plateforme ou genre, records. Au survol, les jeux joués et leur temps. |
| 🃏 | **Cartes à collectionner** | Des boosters gagnés en jouant, des séries tirées des wikis de tes jeux, avec raretés et progression. |
| 🗂️ | **Statuts, notes, collections** | À jouer → En pause → 100 %, notes sur 5, collections automatiques à partir de filtres. Les jeux délaissés depuis un mois sont signalés. |
| 🎮 | **Mode manette** | Thème façon PS5, tirage au sort en roue, compatibilité DualSense par jeu (DS4Windows, y compris Nexus via VIIPER / USB/IP). |
| 🧭 | **Découvrir** | Catalogue PC et Switch avec filtres Grandes licences, AAA, exclusivités, VR, rangée Ajoutés récemment, tri et recherche mémorisés. |
| 🎁 | **Jeux gratuits** | Jeux payants offerts en ce moment (Epic, Steam, GOG, Itch.io…), revérifiés toutes les 15 minutes. |
| ⬇️ | **Téléchargements** | Pause / reprise, extraction automatique, rangement propre, ajout direct à la bibliothèque. |
| 🛡️ | **VirusTotal** | Vérification SHA-256 des archives avant extraction, avec ta propre clé. |
| 🎮 | **Sauvegarde des parties** | Fichiers de sauvegarde des jeux (Unreal, Unity, Steam, émulateurs, Switch) copiés après chaque partie, versions gardées, restauration en un clic. |
| 💾 | **Sauvegardes auto** | Copie précédente + une copie par jour (7 gardées), restauration automatique si le fichier est abîmé. |
| 🔄 | **Mises à jour intégrées** | Détectées sur GitHub, vérifiées (SHA-256) et installées en silence. |
| 🔬 | **Espace Debug** | Explorateur de données, console SQL en lecture seule, inspecteur d'images, réseau et journal. |

## 🧠 Comment ça marche

### Architecture

```mermaid
flowchart LR
    subgraph UI["🖥️ Interface · React 19"]
        direction TB
        P1[Accueil]
        P2[Bibliothèque & Fiches]
        P3[Découvrir]
        P4[Téléchargements]
        P5[Statistiques]
        P6[Mode manette]
    end

    subgraph MAIN["⚙️ Processus principal · Electron"]
        direction TB
        L[library.ts<br/>Bibliothèque & Scan]
        S[sources.ts<br/>Fiches]
        LA[launcher.ts<br/>Lancement & sessions]
        D[downloads.ts<br/>Transferts & extraction]
        E[emulation/<br/>Eden]
        C[controllerCompat.ts<br/>DualSense]
    end

    subgraph EXT["🌐 Services & outils"]
        direction TB
        API[(Steam · IGDB<br/>SteamGridDB)]
        RELAY[(Relais AppJeux<br/>clés côté serveur)]
        VT[(VirusTotal)]
        WIN[[PowerShell<br/>Windows]]
        DS4[[DS4Windows<br/>HidHide]]
    end

    JSON[("📄 JSON<br/>%APPDATA%\appjeux")]

    UI <-- IPC via preload --> MAIN
    S --> API
    S -. sans clé perso .-> RELAY
    RELAY --> API
    D --> VT
    LA --> WIN
    C --> DS4
    L --> JSON
```

> **Choix techniques** — Electron plutôt que Tauri (aucune chaîne C++/Rust à installer), **zéro module natif** : la bibliothèque est un simple fichier JSON et les infos système sont lues via PowerShell.

### Le lancement d'un jeu

```mermaid
sequenceDiagram
    actor Toi
    participant A as AppJeux
    participant M as Manette
    participant J as Jeu

    Toi->>A: ▶ Jouer
    A->>A: Animation plein écran (bannière + logo)
    A->>M: Mode de compatibilité<br/>(natif · DS4Windows · Steam Input)
    A->>J: Lancement (PC ou Eden)
    loop Sonde
        A->>J: Fenêtre visible, grande et stable ?
    end
    A-->>Toi: La transition s'efface, le jeu passe devant
    Note over A,J: Session suivie (veille et inactivité exclues)
    J-->>A: Fin de partie
    A->>M: Referme DS4Windows s'il l'avait ouvert
    A-->>Toi: Retour au launcher + temps de jeu à jour
```

### Du téléchargement à la bibliothèque

```mermaid
flowchart LR
    A([⬇️ Télécharger]) --> B{Source}
    B -->|Lien direct| C[Transfert<br/>pause · reprise]
    B -->|MEGA| C
    B -->|GoFile| C
    C --> V{VirusTotal<br/>activé ?}
    V -->|oui| H[SHA-256 → rapport]
    H -->|signalé / inconnu| W[[⏸️ En attente<br/>de ta décision]]
    H -->|propre| X
    V -->|non| X[📦 Extraction<br/>ZIP · RAR · 7z · TAR]
    X --> R["Rangement à plat<br/>D:\Jeux\MonJeu\Jeu.exe"]
    R --> S[🔍 Scan ciblé]
    S --> L([📚 Bibliothèque<br/>+ Fiche en arrière-plan])
    X -. échec .-> K[[Archive conservée]]
    S -. succès .-> Z[🗑️ Archive supprimée]
```

> Rien n'est jamais exécuté ni installé automatiquement : si l'archive ne contient qu'un installateur, c'est à toi de le lancer.

## 🚀 Démarrer

### Installer

Télécharge **AppJeux-Installation** depuis la [dernière release GitHub](https://github.com/FV-1/AppJeux/releases/latest), ou lance le dernier `AppJeux Setup … .exe` de `dist/`. L'installateur permet de choisir le dossier, d'ajouter un raccourci sur le bureau et de démarrer avec Windows en mode manette ; une installation existante est mise à jour au même endroit. Ensuite, la mise à jour intégrée s'occupe du reste.

> ⚠️ L'installateur n'est pas signé : si SmartScreen s'affiche, clique sur **Informations complémentaires › Exécuter quand même**.

Tes données (bibliothèque, images en cache, sauvegardes) vivent dans `%APPDATA%\appjeux`.

### Brancher les services (optionnel)

Dans **Paramètres › Clés API** :

| Clé | Ce qu'elle débloque |
| --- | --- |
| **Steam** | Temps de jeu Steam, catégories (dont prise en charge DualSense) |
| **IGDB** | Titres, descriptions, captures, bandes-annonces du catalogue Switch |
| **SteamGridDB** | Jaquettes verticales, fonds et logos de meilleure qualité |
| **VirusTotal** | Vérification des archives avant extraction (clé chiffrée par Windows) |

Toutes ces clés sont **facultatives** : sans clé à toi, AppJeux passe par son relais pour IGDB, SteamGridDB et Steam. Seul VirusTotal demande ta propre clé.

## 🛠️ Développer

```sh
npm install
npm run dev        # appli en mode développement, rechargement à chaud
npm test           # tests unitaires et d'interface (Vitest + Testing Library)
npm run typecheck  # vérification TypeScript
npm run check      # les deux à la suite
npm run dist       # construit l'installateur dans dist/
npm run clean      # nettoie out/ et garde les deux derniers installateurs
```

> 🧪 `APPJEUX_DATA=<dossier>` lance l'appli sur un autre dossier de données : parfait pour tester sans toucher à ta vraie bibliothèque.

### Publier une mise à jour

```sh
npm run release -- "Nouveautés de la version"          # 0.9.48 → 0.9.49
npm run release -- "Nouveautés de la version" minor    # 0.9.48 → 0.10.0
```

```mermaid
flowchart LR
    A[npm run release] --> B[Version +1] --> C[Build installateur]
    C --> D[(AppJeux-mises-a-jour<br/>+ derniere-version.json)]
    D -. surveillé en continu .-> E[🔔 Bannière + popup]
    E --> F["Installer et redémarrer<br/>/S --force-run"]
    C --> G[Commit + tag vX.Y.Z<br/>poussés sur GitHub]
    G --> H[⚙️ Workflow Release<br/>check + build Windows]
    H --> I([📦 Release GitHub<br/>notes du CHANGELOG])
    I -. surveillé par l'appli .-> E
```

> ✅ Le workflow **Vérifications** lance TypeScript et les tests à chaque push sur `main` et sur chaque pull request. `APPJEUX_NO_GITHUB=1` garde une publication purement locale.

### Organisation du code

```text
src/
├── main/            ⚙️  Processus Electron
│   ├── library.ts       Bibliothèque et Scan
│   ├── sources.ts       Fiches Steam / IGDB / SteamGridDB
│   ├── images.ts        Cache d'images
│   ├── launcher.ts      Lancement et suivi des sessions
│   ├── downloads.ts     Transferts, extraction, VirusTotal
│   ├── emulation/       Intégration Eden (Switch)
│   ├── ipc/             Canaux entre interface et processus principal
│   └── windows.ts       Infos Windows via PowerShell
├── renderer/        🖥️  Interface React
│   └── src/pages/       Accueil, Bibliothèque, Fiche, Découvrir,
│                        Téléchargements, Statistiques, Mode manette, Debug…
└── shared/          🔗  Types et filtres partagés
prototype/           🎨  Maquettes et sources du design (hors appli)
```

## 📖 Pour aller plus loin

Le [**guide détaillé**](docs/GUIDE.md) couvre tout le reste en profondeur :

- 🎬 [Transition au lancement](docs/GUIDE.md#transition-au-lancement-dun-jeu)
- 🧭 [Catalogue Nintendo Switch et IGDB](docs/GUIDE.md#catalogue-nintendo-switch-et-igdb)
- ⬇️ [Téléchargements](docs/GUIDE.md#téléchargements) et [VirusTotal](docs/GUIDE.md#virustotal)
- 🎮 [Mode manette](docs/GUIDE.md#interface-en-mode-manette) et [compatibilité DualSense](docs/GUIDE.md#compatibilité-manette-dualsense)
- ⏱️ [Temps de jeu, statuts et sauvegardes](docs/GUIDE.md#temps-de-jeu-statuts-et-sauvegardes)
- 🔬 [Espace Debug](docs/GUIDE.md#debug)

Et aussi : [CHANGELOG](CHANGELOG.md) · [Glossaire](GLOSSARY.md) · [Intégration Eden](INTEGRATION_EMULATION_EDEN.md)

---

<p align="center"><sub>Fait avec ❤️ par Victor Falchun</sub></p>

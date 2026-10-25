# Nouveautés d'AppJeux

`npm run release -- "…"` ajoute ici la version publiée, avec ses notes et le contenu de « Non publié ».

## Non publié

## 0.8.37 — 25/10/2026

Statistiques : calendrier adapté à la largeur de la fenêtre, chiffres de l'année sur une ligne.

- Statistiques : le calendrier s'adapte à la largeur de la fenêtre (plus de défilement horizontal, centré sur grand écran) ; les 4 chiffres de l'année restent sur une ligne.

## 0.8.36 — 25/10/2026

Statistiques : les mois du calendrier sont alignés sur leurs semaines.

- Statistiques : les mois du calendrier sont alignés sur les semaines de leurs jours.

## 0.8.35 — 25/10/2026

Clés API chiffrées par Windows, liens et navigation filtrés, catalogue de liens remplaçable sans republier, Electron 44.9.3.

- Clés IGDB, SteamGridDB et Steam chiffrées avec le stockage sécurisé de Windows (`cles-api.bin`). Elles ne sont plus enregistrées dans `bibliotheque.json`, ses copies de secours ni l'export, et l'interface ne les reçoit plus. Les clés déjà enregistrées sont déplacées automatiquement au premier démarrage.
- Seuls les liens `https` s'ouvrent depuis l'interface ; la fenêtre ne peut plus naviguer hors d'AppJeux ; le preload tourne dans le bac à sable.
- Catalogue de liens rangé dans `data/` ; un `catalogue.json` déposé dans le dossier de données le remplace sans republier.
- Dépôt : fins de ligne LF, `npm run check`, rapports d'audit terminés archivés.
- Electron 44.9.3, electron-builder 26.18.0, Vite 8.3.5.

## 0.8.34 — 25/10/2026

Statut et note des jeux, page Statistiques, temps de jeu Steam, liste de souhaits avec alertes de promo, collections automatiques, sélection multiple, retrait annulable, recherche rapide, copies de secours et reprise automatique, export / import, veille du PC non comptée, onglets Découvrir et Téléchargements en mode manette, et les corrections de [l'audit du 25/10](rapports/archives/audit-2026-10-25.md).

## 0.8.33 — 25/10/2026

- Loterie : 12 jaquettes différentes et le gagnant préchargés à l'ouverture, départ après chargement (3 s au plus) ; jaquette introuvable remplacée par l'en-tête du jeu ; tirage suivant préparé pendant le défilement.
- Préparation qui restait bloquée quand React montait deux fois la fenêtre.

## 0.8.32 — 25/10/2026

- Loterie « Au hasard » dans la Bibliothèque et Découvrir : bobine animée, sons, confettis, plusieurs tirages, pas deux fois le même gagnant de suite.
- (0.8.31) Visuels réduits à l'enregistrement, descriptions chargées à l'ouverture d'une Fiche, seul le jeu modifié est redessiné, partie en cours enregistrée chaque minute et récupérée après un plantage, images décodées de façon asynchrone.

## 0.8.30 — 25/10/2026

Nouvelle Fiche : bannière « cinéma » avec Jouer agrandi et barre d'outils, panneau de progression (Temps de jeu, durée IGDB, Plateforme, Poids), onglets en pastilles, présentation réorganisée, médias plafonnés.

## 0.8.27 — 24/10/2026

Mise sous Git : launcher, mode manette, téléchargements, popups d'événements, Paramètres en onglets et overlay des statistiques en jeu (FPS via PresentMon, CPU, GPU, VRAM, RAM).

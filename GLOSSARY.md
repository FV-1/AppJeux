# AppJeux

Launcher de bureau personnel qui centralise les jeux installés sur le PC, en particulier ceux installés hors de toute plateforme, et les présente avec jaquette, présentation et caractéristiques.

## Bibliothèque

**Bibliothèque**:
L'ensemble des Jeux connus du launcher.
_Avoid_: Collection (réservé aux regroupements personnalisés, v2), catalogue

**Jeu**:
Un jeu installé sur le PC, identifié par son Dossier d'installation et lancé via son Exécutable principal ou sa Plateforme.
_Avoid_: Titre, app, entrée

**Plateforme**:
Un service de distribution (Steam, Epic Games, GOG, Ubisoft Connect) dont les jeux installés sont importés automatiquement dans la Bibliothèque ; un Jeu sans Plateforme est dit « hors plateforme ».
_Avoid_: Store, launcher tiers, boutique

**Dossier de bibliothèque**:
Un dossier déclaré par l'utilisateur, dont chaque sous-dossier est examiné comme un Jeu candidat lors d'un Scan.
_Avoid_: Dossier surveillé, source, répertoire racine

**Dossier d'installation**:
Le dossier sur le disque qui contient les fichiers d'un Jeu.
_Avoid_: Chemin du jeu, dossier du jeu

**Jeu candidat**:
Un sous-dossier repéré par un Scan, en attente de validation par l'utilisateur avant de devenir un Jeu.
_Avoid_: Jeu détecté, suggestion

**Candidat ignoré**:
Un Jeu candidat refusé par l'utilisateur, que les Scans suivants ne proposent plus.
_Avoid_: Candidat rejeté, exclusion

**Jeu introuvable**:
Un Jeu dont le Dossier d'installation n'existe plus à l'emplacement connu ; il conserve sa Fiche et son Temps de jeu.
_Avoid_: Jeu supprimé, jeu manquant, jeu désinstallé

**Scan**:
L'examen des Dossiers de bibliothèque pour y repérer de nouveaux Jeux candidats.
_Avoid_: Import, synchronisation

**Collection**:
Un regroupement de Jeux choisi par l'utilisateur, par exemple « Coop » ou « À finir » ; un Jeu peut appartenir à plusieurs Collections.
_Avoid_: Catégorie, tag, liste

## Émulation

**Jeu émulé**:
Un Jeu de console (Nintendo Switch…) dont le Fichier de jeu est lancé par un Émulateur ; il a sa Fiche, ses Collections et son Temps de jeu comme un jeu PC.
_Avoid_: ROM (dans l'interface), jeu console

**Système**:
La machine à laquelle un Jeu est destiné : PC, ou la console d'un Jeu émulé. À ne pas confondre avec la Plateforme, qui est un service de distribution de jeux PC.
_Avoid_: Plateforme (pour une console), support

**Émulateur**:
Le programme qui fait tourner les Jeux émulés d'un Système, par exemple Eden pour la Nintendo Switch.
_Avoid_: Lanceur, core

**Fichier de jeu**:
Le fichier (NSP, XCI) qui contient un Jeu émulé ; AppJeux le référence à son emplacement et ne le copie, déplace ni supprime jamais. Les mises à jour et contenus additionnels ne sont pas des Jeux : ils s'installent dans l'Émulateur.
_Avoid_: ROM, image, archive

**Dossier de jeux émulés**:
Un dossier déclaré dans Paramètres › Émulation, dont les Fichiers de jeu sont ajoutés à la Bibliothèque lors de son Scan.
_Avoid_: Dossier de bibliothèque (réservé aux jeux PC)

## Lancement

**Exécutable principal**:
Le fichier exécutable lancé par le bouton « Jouer » d'un Jeu.
_Avoid_: Exe, binaire, raccourci

**Action secondaire**:
Une autre manière de lancer un Jeu, avec son propre exécutable et ses arguments, par exemple « Configurer » ou « Mode DX11 ».
_Avoid_: Raccourci, option de lancement

**Session de jeu**:
Une période continue pendant laquelle au moins un programme issu du Dossier d'installation d'un Jeu est en cours d'exécution.
_Avoid_: Partie, run

**Temps de jeu**:
La somme des durées des Sessions de jeu d'un Jeu. Pour les jeux Riot, les Sessions lancées hors d'AppJeux sont retrouvées dans les journaux du Riot Client et de VALORANT ; elles ne rapportent pas de Booster.
_Avoid_: Playtime, heures

**Mode de compatibilité manette**:
La manière dont la DualSense est présentée à un Jeu au lancement : automatique, native, manette Xbox (traduite par DS4Windows) ou Steam Input ; choisie par Jeu.
_Avoid_: Profil manette, émulation, mapping

## Informations

**Fiche**:
Les informations descriptives d'un Jeu (présentation, genres, développeur, date de sortie, visuels, Config requise), issues de sources en ligne et conservées localement.
_Avoid_: Métadonnées, infos, page du jeu

**Rapprochement**:
L'association d'un Jeu à sa Fiche, à partir de son nom nettoyé, que l'utilisateur peut corriger.
_Avoid_: Matching, identification, scraping

**Jaquette**:
L'image verticale qui représente un Jeu dans la grille de la Bibliothèque.
_Avoid_: Cover, vignette, poster

**Ambiance**:
La couleur vive de la Jaquette d'un Jeu, posée en voile léger derrière l'Accueil et sa fiche.
_Avoid_: Thème, teinte (réservé à la Teinte des jaquettes, qui change d'image)

**Lampe torche**:
Le mode où la fiche d'un Jeu d'horreur est dans le noir et la souris l'éclaire, avec une batterie qui se vide.
_Avoid_: Mode horreur, mode sombre (le thème de l'appli est déjà sombre)

**Ville du disque dur**:
La vue des Statistiques où chaque Jeu installé est un immeuble, haut comme sa taille sur le disque et éclairé selon sa dernière partie.
_Avoid_: Carte du disque, graphique 3D

**Config requise**:
Les caractéristiques matérielles minimales et recommandées annoncées par l'éditeur pour un Jeu.
_Avoid_: Prérequis, specs, configuration système

**Verdict de compatibilité**:
L'estimation « Recommandée / Minimum / Insuffisant / Non évaluable » obtenue en comparant la Config requise au matériel du PC.
_Avoid_: Score, benchmark, test de config

**Sauvegarde des parties**:
La copie, dans un dossier à part, des fichiers où un Jeu enregistre la progression du joueur ; chaque copie est une Version, gardée tant qu'elle fait partie des plus récentes.
_Avoid_: Backup, cloud, sauvegarde (seul, réservé aux copies de la bibliothèque d'AppJeux)

**Poids**:
La taille réelle qu'occupe le Dossier d'installation d'un Jeu sur le disque.
_Avoid_: Taille, espace disque (réservé à l'espace requis annoncé dans la Config requise)

## Cartes à collectionner

**Carte**:
Une image d'un Jeu à collectionner, d'une famille qui fixe sa rareté : Scène, Ennemi, Objet (Commune) ; Artwork, Arme, Pouvoir, Carte du jeu (Rare) ; Personnage (Épique) ; Boss, Jaquette (Légendaire). Elle peut aussi être obtenue en version holographique, comptée à part.
_Avoid_: Vignette, sticker

**Série**:
L'ensemble des Cartes d'un Jeu (250 au plus), composé une fois d'après IGDB, le wiki Fandom du jeu et les visuels de la Fiche, puis figé : il peut être complété, jamais réduit. Elle reste dans l'album, archivée, si le Jeu est retiré de la Bibliothèque.
_Avoid_: Set, collection (réservé aux Collections de Jeux), deck

**Booster**:
Un paquet de cinq Cartes à ouvrir, gagné par une heure de jeu (Booster du Jeu), chaque jour ou à un jalon (Booster général, tiré dans toutes les Séries de la Bibliothèque).
_Avoid_: Pack, pochette

**Palier de série**:
Une part de la Série obtenue (25, 50 ou 75 %) qui rapporte un Booster général ; la Série complète en rapporte deux.
_Avoid_: Succès, niveau

**Poussière**:
La monnaie obtenue en recyclant les Cartes en double, qui sert à fabriquer une Carte manquante.
_Avoid_: Points, crédits

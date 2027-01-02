# Nouveautés d'AppJeux

`npm run release -- "…"` ajoute ici la version publiée, avec ses notes et le contenu de « Non publié ».

## Non publié

## 0.9.52 — 02/01/2027

La manette ne contrôle plus AppJeux pendant que tu joues : elle n'est écoutée que si AppJeux est au premier plan.

- Manette : AppJeux n'écoute plus la manette quand un jeu (ou une autre fenêtre) est au premier plan, même s'il reste affiché derrière ou sur un deuxième écran. Le bouton PS / Xbox le ramène toujours devant.

## 0.9.51 — 30/12/2026

Tri « Score Metacritic » dans Découvrir, avec le score en pastille de couleur sur les jaquettes (relevé une fois en arrière-plan).

- Découvrir : nouveau tri « Score Metacritic » (jeux PC), des mieux notés aux moins bien notés, les jeux sans note à la fin ; le score s'affiche en pastille de couleur sur les jaquettes. Les scores sont relevés une fois en arrière-plan sur Metacritic (environ une page par seconde, gardés ensuite), et celui de la fiche Steam prend le dessus quand elle en a un.

## 0.9.50 — 30/12/2026

Fiche des jeux de Découvrir sur le modèle de la Bibliothèque : bannière cinéma, note Metacritic (lue sur Metacritic quand Steam ne la donne pas), pastille de couleur pour la compatibilité de ton PC, Config requise et Installation en panneaux.

- Découvrir : la fiche d'un jeu reprend celle de la Bibliothèque, adaptée à un jeu qu'on n'a pas encore. Bannière « cinéma » avec studio, sortie et genres sous le logo ; Télécharger, puis le menu des autres actions et la liste de souhaits en icônes ; sous les boutons, une pastille de couleur dit si ce PC fait tourner le jeu (vert : à l'aise, orange : jouable, rouge : insuffisant) et ouvre la Config requise. À droite, la note (Metacritic, sinon IGDB) avec sa barre, les évaluations Steam, la plateforme, la version et le poids. Onglets Présentation et Médias ; Config requise et Installation s'ouvrent dans un panneau latéral. Les liens du jeu (Steam, avis, site officiel, IGDB, Metacritic) sont dans la Présentation et ne sont plus répétés dans le menu. Même bannière pour un jeu Steam possédé mais pas installé.
- Découvrir : le score Metacritic s'affiche aussi pour les jeux dont la fiche Steam ne le donne pas : il est lu sur la page Metacritic du jeu à l'ouverture de sa fiche, avec la note IGDB en dessous quand les deux existent, et un lien Metacritic dans la Présentation.

## 0.9.49 — 30/12/2026

Succès sur la fiche de jeu (Steam et émulateur Goldberg / GSE), bulles de détail au survol des Statistiques, et boosters de Cartes conservés tant qu'on ne déchire pas le paquet.

- Succès : sur la fiche, une icône Succès (pour les jeux Steam, et les jeux installés hors Steam avec un émulateur Steam Goldberg / GSE) suit leurs succès, automatiquement pour les jeux Steam (interrupteur pour le couper), sur demande pour les autres. Le panneau montre l'avancement (17 / 60…), puis la liste avec icônes et dates, débloqués d'abord ; le compte s'affiche à côté de l'icône. Liste lue sur Steam Community (profil public, sans clé), débloqués lus sur le profil Steam ou dans la sauvegarde locale de l'émulateur. Si Steam limite les requêtes, un second essai est fait et la dernière lecture reste affichée.
- Statistiques : au survol d'une case du calendrier, d'une heure, d'un jour de la semaine, d'un mois ou d'une plateforme / d'un genre, une bulle montre les jeux joués et leur temps.
- Cartes : un booster n'est plus retiré du compte quand on ferme son paquet sans l'ouvrir (clic à côté, Échap) ; les cartes ne sont tirées qu'en déchirant le paquet.
- Cartes, mode test : bandeau refait (texte et « Quitter » sur une ligne, champs titrés, interrupteur au lieu de la case à cocher) et bouton « + 1 booster » qui ajoute un vrai booster du jeu choisi aux boosters à ouvrir.

## 0.9.48 — 29/12/2026

DS4Windows Nexus reconnu (manette virtuelle via VIIPER et USB/IP, emplacement au choix dans Paramètres › Manette) et fiche de jeu allégée : Config requise, Sauvegardes et Réglages passent en icônes qui ouvrent un panneau latéral.

- Manette : DS4Windows Nexus est reconnu (nom de produit « DS4Windows Nexus », version affichée « Nexus 1.0.2 »). Sa manette Xbox virtuelle passe par VIIPER et USB/IP au lieu de ViGEmBus : AppJeux vérifie la présence du contrôleur USB/IP et reconnaît comme virtuelle une manette branchée dessus. Paramètres › Manette › « Traduction en manette Xbox » montre le DS4Windows trouvé et permet de choisir son emplacement s'il est rangé ailleurs (Nexus se décompresse là où on le met). Si une version ne connaît plus `-command Shutdown`, AppJeux ferme sa fenêtre avant de forcer l'arrêt.
- Fiche d'un jeu : seuls Présentation et Médias restent en onglets. Config requise, Sauvegardes, Réglages et le dossier d'installation deviennent des icônes à droite ; les trois premiers s'ouvrent dans un panneau latéral (Échap, la croix ou un clic à côté le ferment) sans quitter la Présentation.

## 0.9.47 — 29/12/2026

Jaquettes Découvrir réparées (DLC remplacés par leur jeu, visuels manquants recherchés à nouveau), vignettes plus nettes, fin d'un processeur occupé par la recherche des sauvegardes, Accueil et fiche allégés.

- Découvrir : les jeux restés sans jaquette (1666: Amsterdam…) après un échec de la requête Steam ne sont plus marqués « visuels vérifiés » : leurs visuels sont cherchés à nouveau.
- Découvrir : un titre reconnu comme un DLC, un artbook ou un pack d'extension (Les Sims 4 → « À la fac », LEGO Star Wars → « Andor Pack »…) est remplacé par son jeu de base, avec sa vraie jaquette au lieu d'une bannière recadrée et floue. Tous les visuels sont revérifiés une fois.
- Performances : l'appli n'occupe plus un cœur du processeur pendant plusieurs minutes en cherchant les sauvegardes. Le test de la clé de registre d'un jeu Unity (Fall Guys : 692 valeurs, 1,4 Mo) lisait toute la clé ; il ne lit plus que sa valeur par défaut (72 ms).
- Accueil allégé : chaque jeu n'y apparaît qu'une fois (bannière, Joués récemment, Suggestion du jour, À finir, Ajoutés récemment). « Jamais lancés » rejoint « Ajoutés récemment » (mention « Jamais lancé »), « En chiffres » est retiré (bloc disque et Statistiques), la Suggestion du jour garde Jouer et Autre idée, et un clic sur son image ou son titre ouvre la fiche.
- Fiche : plus de rangée Médias en double dans la Présentation (onglet Médias). « Ton PC : jouable » s'écrit en texte neutre ; seul un PC sous le minimum est signalé en rouge.
- Barre latérale : plus d'exemple sous Collections quand il n'y en a aucune.
- Vignettes des jaquettes plus nettes (réduction de meilleure qualité, JPEG moins compressé) ; les anciennes sont refaites.

## 0.9.46 — 29/12/2026

Nouvel installateur aux couleurs d'AppJeux : étagère du logo, interrupteurs pour le raccourci et le démarrage en mode manette, progression animée, mise à jour d'une installation existante.

- Nouvel installateur aux couleurs d'AppJeux (AppJeux-Installation sur la page GitHub) : fenêtre sombre avec l'étagère du logo, choix du dossier, interrupteurs « Raccourci sur le bureau » et « Démarrer avec Windows en mode manette », progression qui remplit l'étagère, puis « Lancer AppJeux maintenant ». Une installation existante est retrouvée et mise à jour au même endroit, y compris pour tous les utilisateurs (Windows demande alors l'autorisation). Les mises à jour automatiques ne changent pas.

## 0.9.45 — 29/12/2026

Découvrir : onglet Installation avec les instructions du catalogue, filtre et badges VR, rangée et tri Ajoutés récemment. Les jeux téléchargés se lancent avec l'exécutable indiqué par le catalogue. Cartes créées même avec des clés IGDB refusées.

- Découvrir : nouvel onglet « Installation » sur la fiche des jeux PC, avec les instructions du catalogue (exécutable à lancer, manips pour le français, le plein écran, le multijoueur…). La version du jeu et la mention « Compatible VR » ou « VR uniquement » s'affichent aussi.
- Découvrir : filtre « VR », badge VR sur les jaquettes, rangée et tri « Ajoutés récemment ».
- Téléchargements : après l'extraction, le jeu est ajouté avec l'exécutable indiqué par le catalogue (Setup.exe, Launcher.exe, bin\win_x64\…) au lieu d'un exécutable deviné. Les jeux qui se lancent par Setup.exe n'étaient pas ajoutés du tout.
- Cartes : avec des clés IGDB personnelles refusées par Twitch, l'album restait vide et les Boosters ne s'ouvraient pas (« les jeux n'ont pas encore de Fiche »). Les séries sont maintenant créées à partir des jaquettes et captures des fiches, puis complétées avec les personnages IGDB dès que les clés sont corrigées. Le message d'un Booster impossible à ouvrir dit la vraie raison.

## 0.9.44 — 26/12/2026

Nouvelle page Jeux gratuits : les jeux payants offerts en ce moment sur Epic, Steam, GOG, Itch.io et d'autres, avec leur fiche et le temps restant.

- Nouvelle page « Jeux gratuits » : les jeux payants offerts en ce moment sur Epic Games, Steam, GOG, Itch.io, IndieGala et d'autres, avec le temps restant, le prix habituel et un bouton pour les récupérer. Les prochains jeux offerts par Epic sont annoncés aussi.
  - Un clic sur un jeu ouvre sa fiche, comme dans Découvrir : bande-annonce, captures, présentation et config requise comparée à ton PC, avec « Récupérer » en bouton principal.
  - Vérification toutes les 15 minutes et dès qu'une offre commence ou se termine ; le menu affiche le nombre de nouveaux jeux.

## 0.9.43 — 25/12/2026

Tes parties de Valorant sur sa fiche, statut « En pause » et question sur les jeux laissés de côté.

- Nouveau statut « En pause ». Si tu n'as pas touché à un jeu en cours depuis un mois, l'Accueil te demande s'il est terminé ou en pause ; un jeu en pause repasse « En cours » dès que tu y rejoues.
- Fiche de VALORANT : tes parties avec carte, agent, score et résultat, et ton bilan par carte et par agent. Tout vient des journaux du jeu sur ton PC.

## 0.9.42 — 25/12/2026

Design plus sobre : Statistiques avec ton temps de jeu en grand, fiches sans verre dépoli, fenêtres de question et interrupteurs plus discrets.

- Statistiques : ton temps de jeu s'affiche en grand, le reste (jours joués, série, sessions) tient dans une phrase au lieu de quatre cartes identiques.
- Fiches : fini le verre dépoli, les boutons et le panneau posés sur l'image ont un fond sombre uni, plus lisible.
- Fenêtres de question sans trait de couleur en haut ; interrupteurs et messages sans rebond.

## 0.9.41 — 25/12/2026

Animations refaites : la sélection glisse dans le menu et les onglets, les pages et fenêtres arrivent en douceur, les boutons réagissent au clic.

- Animations refaites, plus douces et toutes au même rythme.
  - Menu de gauche, onglets et sélecteurs : la sélection glisse d'un élément à l'autre au lieu de sauter.
  - Pages, fiches, fenêtres, menus et messages arrivent en fondu avec un léger mouvement ; sur une fiche, le contenu monte en cascade.
  - Les boutons s'enfoncent un peu au clic, les jaquettes se soulèvent au survol et apparaissent en fondu, les barres et graphiques se remplissent.
  - « Réduire les animations » de Windows coupe toujours tout.

## 0.9.40 — 25/12/2026

Verdicts « Ton PC » corrigés : la plupart des jeux ne sont plus annoncés au minimum à tort. L'image fixe ne transparaît plus à travers la vidéo des pages de jeu.

- Page d'un jeu : l'image fixe de la bannière ne transparaît plus à travers la bande-annonce en fond.
- « Ton PC peut-il le faire tourner ? » corrigé : la plupart des jeux étaient annoncés au « minimum » à tort.
  - Un jeu qui ne publie pas de config recommandée n'est plus bloqué au minimum quand ton PC le dépasse nettement.
  - Vieilles cartes, puces intégrées et formulations vagues (« Intel Core i5 », « NVIDIA 970 », « compatible DirectX 9 ») sont reconnues.
  - Écart entre processeurs i5 / i7 et Ryzen 5 / 7 ramené à ce qu'il est en jeu. Les verdicts s'appellent maintenant « À l'aise », « Jouable » et « Insuffisant ».

## 0.9.39 — 22/12/2026

Recherche intelligente partout : acronymes, chiffres romains, mots collés et fautes de frappe.

- Recherche intelligente partout (Ctrl + K, Bibliothèque, Découvrir, jeux Steam non installés, collections, mode manette) : sigles (« gta5 », « rdr2 », « cod bo3 », « botw »), chiffres romains ou non, mots collés, accents oubliés et fautes de frappe (« valornt », « holow knigt »). Les noms approchants n'apparaissent que si rien ne correspond vraiment.

## 0.9.38 — 22/12/2026

Page Cartes refaite avec une barre de progression par série, Espace disque en mosaïque, recherche Ctrl + K étendue à Découvrir et à Steam, zoom dans la ville du disque dur et Paramètres allégés.

- Recherche rapide (Ctrl + K) : elle trouve aussi les jeux de Découvrir (PC et Switch) et tes jeux Steam non installés, et ouvre directement leur fiche. Le nom du jeu passe avant tout le reste, et les accents, tirets et apostrophes ne comptent plus (« pokemon », « spider man »).
- La ville de ton disque dur se zoome : molette (vers le curseur), boutons ou double-clic, jusqu'à 5 fois. Une fois zoomée, on la déplace en glissant ; « Ville entière » revient à la vue de départ. La molette fait toujours défiler la page quand on ne fait que passer sur la ville.
- Page Cartes refaite, sans la rangée de boutons du haut : tes boosters et un seul bouton « Ouvrir » (« Choisir » pour prendre celui d'un jeu), les séries où tu avances, puis l'album.
  - Une barre de progression partout, avec les chiffres : cartes possédées, total et pourcentage pour tout l'album et pour chaque série, repères des paliers à 25, 50 et 75 %, et cartes manquantes avant le prochain booster offert. Barre dorée quand la série est complète.
  - Le booster du jour s'ajoute et les doublons se recyclent tout seuls en ouvrant la page. Sans booster en attente, elle dit combien de minutes de jeu te séparent du prochain.
- Espace disque en mosaïque : plus un jeu est lourd, plus sa case est grande. Tu cliques sur les jeux dont tu veux te séparer, l'espace récupéré s'affiche sur la barre du disque, puis les désinstalleurs s'ouvrent l'un après l'autre.
- Paramètres allégés : textes raccourcis, explications techniques et boutons en double retirés.
  - Manette : vibrations et sons de navigation n'ont plus qu'une liste chacun (avec « Désactivées » / « Désactivés »), au lieu d'un interrupteur et d'une liste.
  - Bibliothèque : « Rescanner » relit aussi les Plateformes, « Importer maintenant » disparaît ; « Dossiers ignorés » ne s'affiche que s'il y en a. L'ajout manuel d'un jeu reste dans la Bibliothèque.
  - Overlay : les étapes de la mesure des FPS disparaissent une fois faites. Émulation : « Détecter » ne s'affiche que si l'émulateur est introuvable.

## 0.9.37 — 21/12/2026

Mode lampe torche sur les jeux d'horreur, et la ville de ton disque dur dans les Statistiques.

- Mode lampe torche : la fiche d'un jeu d'horreur (thème Horreur d'IGDB) est plongée dans le noir et ta souris sert de lampe. La batterie se vide en 1 min 30 environ, le faisceau rétrécit et grésille quand elle faiblit ; « Recharger » la remplit. Deux yeux guettent dans le noir et s'enfuient quand la lumière les touche, et un message n'est lisible qu'à la lampe.
  - « Allumer la lumière » rend la fiche normale jusqu'à la prochaine visite. Réglage dans Paramètres › Apparence (activé par défaut). Sans animations quand Windows demande de les réduire : pas de grésillement, la batterie ne se vide pas.
- La ville de ton disque dur, en bas des Statistiques : chaque jeu installé devient un immeuble en 3D, d'autant plus haut qu'il pèse lourd (1 étage pour 2 Go), avec sa jaquette sur le toit. Les fenêtres s'allument selon ta dernière partie ; un jeu jamais lancé reste éteint, toit gris. Le plus haut immeuble porte un feu rouge clignotant.
  - La ville sort de terre quand elle apparaît à l'écran, pivote un peu avec la souris et d'un quart de tour avec les flèches. Clic sur un immeuble : sa taille, son temps de jeu, sa dernière visite et une phrase sur lui.
  - « Démolir » lance la vraie désinstallation, après confirmation. Une fois le jeu parti de la bibliothèque, l'immeuble s'écroule dans un nuage de poussière.

## 0.9.36 — 21/12/2026

Ambiance aux couleurs du jeu : le fond de l'Accueil et des fiches prend la couleur de la jaquette, comme sur PS5.

- Ambiance aux couleurs du jeu : le fond de l'Accueil et de la fiche d'un jeu prend la couleur de sa jaquette, comme sur PS5 (la même que pour la barre lumineuse de la DualSense). Sur l'Accueil, elle suit la jaquette survolée et revient au jeu mis en avant. Réglage dans Paramètres › Apparence : Désactivée, Légère (par défaut) ou Marquée.
  - La force s'adapte à la couleur : un vert ou un jaune vifs sont atténués pour garder le texte lisible, un violet ou un bleu profonds renforcés pour rester visibles.
  - Jaquette animée ou presque grise : la couleur est prise sur la bannière. La barre lumineuse de la DualSense en profite aussi (elle restait à la couleur d'accent).

## 0.9.35 — 21/12/2026

Sauvegarde des parties : copie automatique des sauvegardes de tes jeux après chaque partie, versions gardées et restauration en un clic. Grands écrans : pages centrées ; petites fenêtres mieux ajustées.

- Sauvegarde des parties : les fichiers de sauvegarde de tes jeux sont copiés dans un dossier à part après chaque partie, au démarrage et toutes les 6 heures, seulement quand ils ont changé (5 versions gardées par jeu, réglable).
  - Emplacements trouvés tout seuls : Unreal Engine (AppData\Local\<projet>\Saved\SaveGames), Unity (AppData\LocalLow et le registre), émulateurs Steam des jeux hors plateforme (GSE, Goldberg, CODEX, EMPRESS, OnlineFix…), Steam Cloud, dossiers au nom du jeu (Documents, My Games, Saved Games, AppData), dossier « Saves » du jeu, et sauvegardes d’Eden pour les jeux Switch. Journaux, caches, mods et vidéos sont laissés de côté.
  - Nouvel onglet « Sauvegardes » dans la fiche d’un jeu : emplacements (ouvrir, retirer, ajouter un dossier), copies gardées, « Sauvegarder » et « Restaurer » (la partie actuelle est copiée avant).
  - Paramètres › Général › Sauvegardes des parties : activation, dossier des copies (un autre disque ou un dossier Google Drive / OneDrive les protège d’une panne), nombre de versions, « Tout sauvegarder ».
- Grands écrans (2560 × 1440, ultra-larges) : les pages ne s’étirent plus sur toute la largeur. Elles restent centrées à la largeur d’une fenêtre de 1920 px, avec la même mise en page (en 1920, rien ne change). Sur la fiche d’un jeu, la bannière garde son image plein cadre et son contenu s’aligne sur les onglets et la présentation. Plus de grand vide entre la présentation et la colonne de droite, ni de Paramètres collés à gauche avec la moitié de l’écran vide.
- Petites fenêtres (1280 × 720, 960 × 640, moitié d’écran) :
  - la bannière de l’Accueil suit la hauteur de la fenêtre (de 320 à 480 px) : « Joués récemment » reste visible sans défiler ;
  - la bannière de la fiche d’un jeu est moins haute sur un écran bas, et sous 1100 px de large le bloc Temps de jeu passe en bandeau sur trois colonnes (temps de jeu · statut et note · plateforme et poids) au lieu d’une colonne haute : les onglets restent visibles ;
  - barre d’outils de la Bibliothèque et de Découvrir sur une seule ligne avec la barre latérale dépliée (les boutons d’affichage et « … » ne partent plus seuls sur une 2ᵉ ligne).
- Paramètres : le champ de recherche reste collé à 12 px du haut sur une bande de la couleur du fond, le texte qui défile disparaît net au-dessus.
- Téléchargements : petits textes des détails à 12 px au lieu de 10,8 px.

## 0.9.34 — 21/12/2026

Clés API facultatives pour tout le monde : sans clé à soi, AppJeux passe par son relais pour IGDB, SteamGridDB et la liste des jeux Steam.

- Clés API facultatives pour tout le monde : sans clé à soi, AppJeux passe par son relais (un petit serveur qui garde les clés) pour IGDB, SteamGridDB et la liste des jeux Steam possédés. Les clés ne sont jamais dans l'appli ; une clé personnelle passe toujours avant le relais.

## 0.9.33 — 21/12/2026

Nouveau logo : icône de l'appli, installateur et interface.

- Nouveau logo (une étagère de jeux, le dernier penché à la couleur d’accent avec le triangle « Jouer ») : icône de l’appli, de la barre des tâches et des raccourcis, installateur et désinstallateur (icône et bandeau des pages d’accueil et de fin), barre latérale, écran de bienvenue, mode manette et écran de lancement des jeux.

## 0.9.32 — 21/12/2026

Version de test : la mise à jour est trouvée, téléchargée et installée depuis GitHub (publication GitHub plus fiable).

## 0.9.31 — 21/12/2026

Version de test : la mise à jour est trouvée, téléchargée et installée depuis GitHub (tests du mode manette plus fiables).

## 0.9.30 — 21/12/2026

Version de test : la mise à jour est trouvée, téléchargée et installée depuis GitHub.

## 0.9.29 — 20/12/2026

Mises à jour automatiques depuis GitHub : AppJeux détecte seul les nouvelles versions publiées sur GitHub, télécharge l'installateur, le vérifie et l'installe.

- Mises à jour : AppJeux détecte tout seul les nouvelles versions publiées sur GitHub (releases du dépôt), en plus du dossier de publication local. Vérification au démarrage, toutes les 15 minutes et au retour sur l’appli (GitHub au plus toutes les 10 minutes, sauf « Vérifier maintenant »). « Télécharger et installer » récupère l’installateur, affiche la progression, vérifie sa taille et son empreinte SHA-256, puis l’installe. Aucun réglage à faire : le dépôt est public.

## 0.9.28 — 19/12/2026

Mode manette : boutons plus naturels. ☰ ouvre les actions du jeu (menu rapide sur le bouton PS ou ☰ maintenu), second appui pour les actions définitives, favoris dans la légende, ○ dans les filtres revient à la liste.

- Mode manette, boutons revus pour être plus naturels :
  - ☰ (Options) ouvre maintenant les actions du jeu choisi, comme sur PS5 et Xbox, et ☰ les referme. Le menu rapide est sur le bouton PS / Xbox, ou ☰ maintenu (touche M au clavier). Sans jeu choisi, ☰ ouvre toujours le menu rapide. △ ouvre encore les actions.
  - Plus d’action définitive sur un seul appui : effacer l’historique des téléchargements (△), recycler les doublons de cartes (Create) et lancer un téléchargement depuis Découvrir en thème classique (✕) demandent un second appui. Toute autre touche annule.
  - La légende affiche □ « Ajouter aux favoris » / « Retirer des favoris » sur l’Accueil, dans la Bibliothèque et dans la fiche.
  - ○ dans la barre de filtres (Bibliothèque, Découvrir) redescend dans la liste des jeux au lieu de renvoyer à l’Accueil.
  - Bibliothèque : L2 / R2 hors du tri par nom passent en A → Z en le disant, en partant du jeu choisi, au lieu de revenir en haut de la liste.
  - Statistiques : la légende montre ✕ pour les détails du jeu. Booster : « Jeter la carte » retiré de la légende (✕ passe déjà à la suivante).
  - Tirage au sort : □ ne sert plus qu’à relancer ; les sons de la roue suivent le réglage « Sons » du mode manette.

## 0.9.27 — 19/12/2026

Découvrir : plus de fausses jaquettes fabriquées par Steam (image horizontale sur fond flou), par exemple Call of Duty Modern Warfare Remastered : vraie jaquette SteamGridDB ou affiche officielle Steam à la place.

- Découvrir : plus de fausses jaquettes. Pour les jeux dont le studio n’a jamais fourni de jaquette, Steam en fabrique une (l’image horizontale du jeu collée en haut, le reste étiré et flou), par exemple Call of Duty Modern Warfare Remastered, Five Nights at Freddy’s ou Fear & Hunger. Ces 37 jeux reçoivent maintenant une vraie jaquette SteamGridDB, sinon l’affiche verticale de la boutique Steam, sinon leur image horizontale recadrée avec le nom du jeu. La même règle vaut pour la fiche d’un jeu ajouté à la bibliothèque depuis Steam.

## 0.9.26 — 19/12/2026

Mode manette : tirage au sort en plein écran façon console. Jaquettes toujours verticales. Statistiques refaites : calendrier depuis ta première partie, heures et jours de jeu, répartition par plateforme ou genre, plus joués plus lisibles.

- Mode manette : le tirage au sort passe en plein écran, façon console, au lieu de la fenêtre du mode bureau. Les tirages (toute la bibliothèque, à jouer, en cours, favoris) se changent avec LB / RB. Une roue de jaquettes défile de gauche à droite et s’arrête sous la flèche, la jaquette du centre en grand. Le jeu tiré s’affiche ensuite sur sa propre image, nette, avec sa jaquette, ses genres, son temps de jeu, sa dernière partie et sa plateforme, puis Jouer, Voir la fiche et Relancer (← → pour choisir, X relance, Y ouvre la fiche, B revient sur la roue). Les trois jeux tirés juste avant restent en bas.
- Jaquettes toujours verticales : un jeu sans jaquette, ou dont la jaquette est une image horizontale, reçoit tout seul la première jaquette verticale de SteamGridDB (avec la clé SteamGridDB, une recherche par jaquette). Sinon l’image horizontale, recadrée, porte le nom du jeu en bas, comme une vraie jaquette.
- Statistiques (mode bureau) refaites : le calendrier jour par jour commence au mois de ta première partie, sans mois vides avant, et se centre ; à côté, la meilleure journée, la semaine record et les jours sans jouer. Nouveaux graphiques : temps de jeu par heure de la journée et par jour de la semaine, « Où va ton temps » par plateforme ou par genre. « Par mois » part du mois de ta première partie, le bilan donne aussi le mois record. Dans « Les plus joués », le temps et la part du total s’écrivent juste au bout de chaque barre, plus à l’autre bout de la ligne. Un choix « 12 derniers mois » s’ajoute aux années.

## 0.9.25 — 19/12/2026

Mode manette (thème PS5) : fiche des jeux de Découvrir façon boutique, vidéos dans les Captures, filtres par genre et façon de jouer, sortie audio et volume dans les Paramètres. Défilement des Cartes et changements d'onglets plus fluides, Téléchargements allégés.

- Mode manette, thème PS5 : « Voir la fiche complète » du menu « … » ouvre le nouvel écran « À propos du jeu », à l’Accueil comme dans la Bibliothèque, au lieu de l’ancienne fiche à onglets.
- Mode manette, thème PS5 : l’écran Captures montre d’abord les vidéos du jeu (bande-annonce, gameplay), lues en plein écran avec le son : A met en pause, LT / RT reculent ou avancent de 10 s, ← → passent aux images. La carte Captures indique le nombre de vidéos et d’images. Aller sur les dernières captures ne fait plus glisser tout l’écran (ce qui faisait apparaître un morceau d’écran sur la droite).
- Mode manette, Découvrir : ↑ depuis la première rangée ouvre une barre de filtres (tout, liste de souhaits, Solo, Multijoueur, Coop, puis les genres : Action, Aventure, Course automobile…). Les façons de jouer sont relues une fois sur Steam pour les jeux déjà connus. Les avertissements de contenu de Steam (Violence, Gore…) ne comptent plus comme des genres, ici comme dans le reste de l’appli.
- Mode manette, thème PS5 : dans Découvrir, A (✕) ouvre la fiche du jeu, comme une page de la boutique de la console, au lieu de le télécharger : image et logo, Télécharger (ou Installer / Voir sur Steam) et la liste de souhaits, puis en descendant les vidéos et captures, la présentation, les infos (développeur, sortie, genres, modes, taille, Metacritic…) et la config requise avec le verdict de ton PC. Un jeu en plusieurs fichiers propose le choix du fichier.
- Mode manette, Paramètres › Son › Sortie audio : choix du périphérique de sortie de Windows et réglage du volume (← →, A coupe le son), comme dans le centre de contrôle.
- Mode manette, Cartes : la descente dans l’album et dans une Série glisse au lieu de sauter d’une rangée, et la carte choisie (agrandie) n’est plus coupée sous le titre du jeu.
- Mode manette : passer de Cartes à Téléchargements ou de Statistiques à Paramètres ne fait plus apparaître l’écran décalé d’une demi-largeur avant qu’il saute à sa place.
- Mode manette, Téléchargements : plus de pastilles Jouer / Effacer l’historique en double au-dessus de la liste, les commandes restent dans la légende en bas à droite.

## 0.9.24 — 19/12/2026

Mode manette (thème PS5) : chaque carte du jeu ouvre son propre écran plein, dont on ne sort que par Retour. Ta progression, À propos, Captures, Config requise et Collections sont refaits pour se lire de loin.

- Mode manette, thème PS5 : chaque carte du jeu (Ta progression, À propos du jeu, Captures, Config requise, Collections) ouvre son propre écran plein, dont on ne sort que par Retour, qui ramène sur la même carte. Plus d’onglets LB / RB pour passer d’une carte à l’autre, plus de barre Accueil / Bibliothèque, ni Jouer ni Actions : les boutons ne servent qu’à l’écran ouvert. Les écrans sont refaits pour se lire de loin : Ta progression montre le pourcentage de la Série en grand, ses cartes (obtenues d’abord) et l’activité des 14 derniers jours ; À propos garde une seule taille de texte avec les infos à côté ; les Captures passent en plein écran avec ← → et une bande de vignettes qui s’efface ; la Config requise affiche le verdict expliqué en clair puis une ligne par composant (Ton PC, minimum, recommandé, état) ; les Collections sont une liste au centre de l’écran. Le thème classique garde sa fiche à onglets.

## 0.9.23 — 19/12/2026

Téléchargements refaits : le transfert en cours en grand, avec son débit, son temps restant et sa courbe, le reste rangé en « À suivre » et « Terminés ». Graphiques des Statistiques à la couleur d'accentuation, puces sélectionnées de nouveau lisibles avec un accent clair.

- Téléchargements refaits : le transfert en cours occupe le haut de la page, avec la jaquette du jeu, le pourcentage, le débit et le temps restant en gros chiffres, l’heure de fin estimée et la courbe du débit des 5 dernières minutes. Les autres transferts sont rangés en cartes dans « À suivre » (en pause, en vérification, en extraction) et « Terminés » (ajoutés, à extraire, interrompus), chacune avec sa jaquette, une ligne d’état et la commande utile ; le reste (afficher le fichier, arrêter, supprimer…) passe dans le menu « … », et la vérification VirusTotal sous « Vérification et fichier ». Les emplacements des jeux tiennent sur une ligne. Sur la fiche d’un jeu, le suivi affiche le pourcentage en grand. Barres et courbe prennent la couleur d’accentuation. Le mode manette ne change pas.
- Statistiques en couleur : le calendrier, les barres « Par mois » et celles des « Plus joués » reprennent la couleur d'accentuation choisie dans les Paramètres (en dégradé pour le calendrier) au lieu du gris de la 0.9.22. Les puces sélectionnées (année des Statistiques, filtres, statut d'un jeu) gardent un texte blanc : avec un accent clair (vert, jaune…), il devenait sombre et illisible depuis la 0.9.22.

## 0.9.22 — 19/12/2026

Interface plus fine : quatre graisses et six tailles de texte, contrôles et jaquettes aux mêmes mesures, rose réservé à l'action principale, rangées et pages allégées, logos sombres détachés de leur bannière et icônes plus légères. Le mode manette ne change pas.

- Interface plus fine, typographie : quatre graisses seulement (texte normal, libellés et menus en moyen, boutons, noms de jeux et titres en demi-gras, gras réservé aux gros chiffres et au bouton Jouer) et une échelle de six tailles de texte (12, 13, 14, 16, 20 et 28 px, 40 pour les bannières) au lieu d'une vingtaine. La présentation des fiches tient dans une colonne de 720 px (environ 90 caractères par ligne au lieu de 179), avec un chapô en 18 px, normal et gris clair ; les phrases que Steam met en gras ne ressortent plus en blanc. Le mode manette ne change pas.
- Interface plus fine, mesures : trois hauteurs de contrôles seulement, 32 px (petits boutons, puces), 40 px (boutons, champs, listes, sélecteurs) et 48 px (Jouer et boutons posés sur une bannière), au lieu de 42, 44 et 46 px dans la même barre d'outils. Les jaquettes ont la même largeur dans les grilles et les rangées (celle choisie dans Paramètres › Affichage), en colonnes qui tombent les unes sous les autres. Le bord droit ne saute plus entre une page courte et une page qui défile, et les fiches ont la même marge à gauche que les autres pages.
- Interface plus fine, rose et icônes répétées : le rose d'accent est réservé à l'action principale de l'écran (Jouer, Ajouter…) et à ce qui est sélectionné (puce, statut, interrupteur, page en cours). Les liens (« Changer », « Ouvrir », « Tout voir »…) sont gris clair et se soulignent au survol, l'onglet ouvert est souligné en blanc, les barres de progression et les graphiques des Statistiques passent en gris. En vue Bannières, les boutons Jouer (et Installer pour les jeux Steam non installés) sont gris translucide et deviennent roses au survol. L'icône de plateforme n'apparaît plus qu'au survol d'une jaquette ou d'une bannière, et le bouton « … » de la Bibliothèque est une vraie icône, comme ses voisins. Le mode manette ne change pas.
- Interface plus fine, mise en page : Découvrir tient sur une seule barre d'outils, comme la Bibliothèque (recherche aussi large, plateforme, filtres, tri, « Au hasard »), et « Compatibles avec ton PC » ne répète plus les jeux de « Pour toi ». Les rangées de l'Accueil, de Découvrir et des cartes d'une fiche n'ont plus de barre de défilement ni de flèches dans l'en-tête : un fondu sur le bord, des flèches posées sur la rangée au survol, et un lien discret « Tout voir › » à côté du titre, qui ouvre la Bibliothèque déjà triée ou filtrée. Les Favoris ne s'affichent sur l'Accueil qu'à partir de 3 jeux. Téléchargements : les deux dossiers dans une carte « Emplacements », les onglets seulement quand il y a des transferts, un état vide plus compact. Statistiques : le calendrier remplit la carte, avec les jours (L, M, M…) à gauche ; « Par mois » commence au premier mois joué et affiche la valeur au-dessus de chaque barre ; « Les plus joués » tient sur deux colonnes. Fiche d'un jeu : le verdict « Ton PC » passe sous les boutons, en simple texte, les statuts s'alignent en colonnes égales dans un panneau plus opaque, les médias remplissent la ligne (6 vignettes), le graphique par semaine part de la première partie et ne s'affiche qu'à partir de 3 semaines, et les cartes ne montrent que leur image, le nom au survol. Vue Liste : plus d'espace entre les colonnes, et la colonne Note disparaît quand aucun jeu n'est noté. Le mode manette ne change pas.
- Interface plus fine, images : un logo surtout sombre (Lethal Company, CarX…) reçoit un halo clair et fixe pour se détacher de sa bannière ; l'appli mesure la clarté de l'image une fois par session. Dans « Joués récemment », un jeu dont la bannière est presque noire (We Were Here Forever, Abyssal Lapidary) montre sa capture la plus claire. La bannière de l'Accueil n'affiche plus qu'une phrase d'accroche, sans parenthèses ni « stylisé … » (résumés tirés de Wikipédia). Page Cartes : chaque série montre la jaquette entière du jeu, cadrée par le haut, au lieu de la carte « jaquette » recadrée en carré qui coupait les logos (Alien: Isolation, Clair Obscur, Deep Rock Galactic). Le mode manette ne change pas.
- Interface plus fine, nettoyage : les icônes sont tracées d'un trait unique de 1,75 au lieu de 1,9 à 2,2, plus légères, à l'image du texte. Dans le code, les couleurs répétées (menus, séparateurs, fonds d'état, blanc…), les voiles transparents, les ombres et les arrondis des pastilles passent par des variables : 223 couleurs écrites en dur dans les styles du bureau, il en reste 80, propres à un seul élément (couleurs des marques, effets des cartes, page de débogage). Rien d'autre ne change à l'écran, et le mode manette garde ses icônes.

## 0.9.21 — 18/12/2026

Fiches en français grâce à Wikipédia et bandes-annonces de fond sans logos d'éditeur.

- Fiches en français : quand Steam ou IGDB n'ont la présentation d'un jeu qu'en anglais, ou n'en ont pas, AppJeux reprend l'introduction de son article sur Wikipédia en français, avec un lien vers l'article. La recherche se fait en arrière-plan, un jeu à la fois, au démarrage et pour chaque nouvelle fiche ; les présentations déjà en français ou écrites à la main ne sont pas touchées.
- Plus de logos d'éditeur dans les bannières : la bande-annonce jouée en fond (fiche d'un jeu, Découvrir, mode manette) saute son début et son dernier quart, et s'efface pendant les cartons de logos ou de classification d'âge (Bandai Namco, studio, PEGI…), qui laissent voir l'image du jeu.

## 0.9.20 — 15/12/2026

Paramètres du mode manette façon PS5, Bibliothèque et Découvrir qui glissent en douceur jusqu'en bas, et plus de gels en passant sur les jaquettes animées.

- Mode manette : la Bibliothèque et Découvrir glissent en douceur à chaque rangée, jusqu'en bas de la grille. À partir de la 4ᵉ rangée, elles sautaient d'un coup.
- Mode manette : les Options deviennent des Paramètres comme sur la PS5. Une liste de catégories (Manettes, Son, Écran et vidéo, Système), puis deux colonnes : les rubriques à gauche, leurs réglages à droite. Une valeur se choisit dans une petite liste qui s'ouvre sur la valeur actuelle ; chaque style de son s'entend et chaque intensité de vibration se ressent en passant dessus. Nouveau : la version d'AppJeux et la recherche de mise à jour dans Système.
- Plus de gels en passant la souris sur une jaquette animée (VALORANT, Celeste…) : l'animation, qui pèse jusqu'à 50 Mo, se charge à part et ne s'affiche qu'une fois prête, sans être relancée à chaque passage. Elle ne démarre que si la souris s'arrête un instant sur le jeu. Même chose en mode manette et pour les bannières animées.

## 0.9.19 — 15/12/2026

Interface plus sobre et plus fluide : album des Cartes sans à-coups, jaquettes allégées, onglets, arrondis et textes harmonisés, nombreuses corrections d'affichage au bureau et en mode manette.

- Plus fluide : l'album des Cartes défile sans à-coups. Les jaquettes animées (VALORANT, Celeste…) y tournaient en boucle et se redécodaient en continu ; l'album montre maintenant leur aperçu fixe, comme la Bibliothèque. Les jaquettes s'affichent en vignettes à leur taille réelle (fabriquées une fois et gardées sur le disque) au lieu d'images 600×900 à décoder, et Découvrir s'ouvre plus vite (licences et compatibilité avec ton PC ne sont plus recalculées à chaque visite).
- Interface plus sobre : plus de halo violet sous les boutons ni autour des jaquettes choisies, plus de libellés en capitales espacées, plus de cadres en pointillés ni de cartes qui se soulèvent au survol, plus de trait violet au-dessus des titres.
- Accueil : les boutons de la suggestion du jour tiennent sur une ligne, les rangées de jaquettes ont des flèches pour défiler et ne débordent plus sur une 2e ligne, et la section « En chiffres » (avec un raccourci vers les Statistiques) remplace les tuiles de chiffres.
- Même style d'onglets partout (fiche, Découvrir, Téléchargements), même sélecteur PC / Nintendo Switch dans la Bibliothèque et Découvrir, et titres de page alignés (Téléchargements, Paramètres). « Au hasard » remplace « Tirage au sort » sur l'Accueil.
- Corrections d'affichage : « Durée pour finir » et « Dernier scan » ne sont plus collés au texte qui suit, la liste « Ne pas compter l'inactivité » n'est plus tronquée, « sur 931 Go » et le nombre de jeux du menu latéral ne passent plus à la ligne, « il y a 3 heures » sans majuscule en milieu de phrase, nombres avec séparateur de milliers (« 52 606 »), « fiche », « scan », « dossier de bibliothèque » en minuscules dans les phrases.
- Téléchargements : « Aucun transfert en cours » au repos, dossiers PC et Switch présentés de la même façon, et le bouton « Effacer l'historique » n'apparaît que s'il y a quelque chose à effacer.
- Mode manette : genres en français dans « À propos du jeu », vrai symbole du bouton (✕ sur une manette PlayStation) dans l'onglet Téléchargements, et la dernière rangée des grilles s'efface en bas de l'écran au lieu d'être coupée net.
- Moins de variations visuelles : trois arrondis seulement (petits éléments, contrôles, panneaux) au lieu d'une vingtaine, une échelle fixe de tailles de texte (plus de demi-pixels) et deux gris de texte au lieu de trois.
- Temps de jeu : l'Accueil précise que son total couvre toute la période (temps Steam compris), et les Statistiques affichent « Temps de jeu en 2026 », pour qu'on comprenne pourquoi les deux chiffres diffèrent.
- Bibliothèque : le tri s'affiche « Trier par Joués récemment », et la recherche de la page s'appelle « Filtrer la bibliothèque… » pour ne plus se confondre avec « Aller à un jeu… » en haut.
- Cartes : plus de boutons grisés sans explication ; « Recycler les doublons » n'apparaît que s'il y a des doublons, et sans booster en attente l'en-tête indique « 1 par heure de jeu ».
- Mode manette : l'heure et la batterie ne s'affichent plus deux fois quand le menu ou le centre de contrôle est ouvert, Découvrir indique « N jeux sur Steam » (le bureau compte aussi ceux qui n'y sont pas), et Téléchargements et Options ont la même largeur de colonne.

## 0.9.18 — 15/12/2026

VALORANT et les jeux Riot se lancent de nouveau depuis AppJeux (mode bureau et mode manette)

- VALORANT et les autres jeux Riot se lancent de nouveau depuis AppJeux (mode bureau et mode manette). Lancé directement, VALORANT.exe est refusé par Windows, et le Riot Client ne démarre plus le jeu tout seul quand on le lui demande au lancement. AppJeux ouvre donc le Riot Client si besoin, puis lui demande de lancer le jeu, comme son bouton « Jouer ». S'il faut d'abord se connecter ou laisser une mise à jour se faire, le jeu démarre ensuite tout seul (jusqu'à 3 minutes d'attente).

## 0.9.17 — 12/12/2026

Mode manette : thème PS5, interface allégée et plus fluide

- Mode manette : nouveau thème « PS5 » (Options › Affichage, ou Paramètres › Manette). L'Accueil devient une rangée de tuiles carrées aux proportions de la console (jeux joués récemment, puis la tuile Bibliothèque de jeux) : la tuile choisie reste à la même place avec les jeux déjà passés visibles à sa gauche, et son nom s'affiche sous la rangée avec sa plateforme en badge. L'image du jeu choisi remplit l'écran, avec son logo et ses boutons Jouer (en pilule) et « … » (rond) en bas, l'avancement et le temps de jeu en pastilles à droite, et des cartes en dessous (progression, à propos, captures, collections). En descendant dans les cartes, la page défile comme sur la console : la rangée et la barre du haut s'effacent, le jeu monte et les cartes s'agrandissent. La carte « Ta progression » montre les cartes à collectionner du jeu comme des trophées (pourcentage, barre, cartes obtenues). Le bouton « … » ouvre un petit menu à côté du jeu choisi au lieu du panneau latéral. Le menu ☰ devient un centre de contrôle en bas de l'écran, la Bibliothèque passe en tuiles carrées sur toute la largeur, la sélection devient blanche et les sons prennent le style « Console (PS5) ». Le thème remet la taille de l'interface en « Automatique (TV) », la seule où ses proportions sont celles de la console (elle reste réglable), et n'emploie que trois graisses de texte : fine pour les grands titres, normale pour le texte, moyenne pour ce qui est choisi.
- Mode manette plus léger et plus fluide : la légende des boutons ne montre plus que l'essentiel (2 à 4 commandes, « Retour » seulement dans ce qui s'ouvre par-dessus ; L1 / R1 affichés autour des onglets à la place de « Onglets »). Le menu d'actions ne répète plus « Jouer ». Les en-têtes de la Bibliothèque et de Découvrir ne répètent plus le nom du jeu choisi ; dans la Bibliothèque, LT / RT montrent un instant la lettre atteinte. Dans Découvrir, A et Y disent ce qu'ils feront sur ce jeu (Télécharger, Installer avec Steam ou Voir sur Steam ; Ajouter à ma liste ou Retirer de ma liste), et les jaquettes occupent toute la largeur. L'onglet Téléchargements vide n'affiche plus de bouton grisé, et les Statistiques tiennent dans l'écran sans couper leur titre. Plus fluide : la Bibliothèque ne recharge plus d'image ni de bande-annonce de fond (cachées sous le voile sombre) à chaque déplacement, Découvrir s'affiche aussitôt en y revenant, et l'album des Cartes défile sans à-coups. Thème PS5 : la valeur réglée de la ligne choisie (Options) est de nouveau lisible, les interrupteurs passent en bleu, les petits libellés ne sont plus en majuscules et la plateforme de la Fiche prend le badge blanc de l'Accueil.

## 0.9.16 — 01/12/2026

Temps de jeu de VALORANT et des jeux Riot lancés hors d'AppJeux, retrouvé dans leurs journaux

- Temps de jeu de VALORANT (et des autres jeux Riot) lancés hors d'AppJeux : les parties sont retrouvées dans les journaux du Riot Client et de VALORANT (au démarrage, au retour sur AppJeux et toutes les 10 minutes) et comptent dans les Statistiques, la fiche du jeu et le mode manette. Une partie lancée depuis AppJeux n'est jamais comptée deux fois. Ces parties ne rapportent pas de Booster, comme le temps Steam.

## 0.9.15 — 02/11/2026

Cartes : choix du wiki, wiki français, rareté par carte, pitié et paliers, sons et vibrations

- Cartes : choix du wiki Fandom d'une série (aperçu des familles trouvées, aucun wiki ou recherche automatique) ; la série est refaite en gardant les cartes déjà obtenues.
- Cartes : wiki en français quand il en existe un assez fourni (catégories françaises reconnues), anglais sinon.
- Cartes : rareté propre à chaque carte selon l'importance de sa page de wiki (personnages principaux plus rares, figurants moins).
- Progression : une carte nouvelle garantie après 3 boosters sans nouveauté, cartes manquantes favorisées dans les boosters d'un jeu, un booster à 25, 50 et 75 % d'une série.
- Sons de l'ouverture des boosters (déchirure, tension, révélation selon la rareté) et vibrations en mode manette ; réglage dans Paramètres › Général.
- Le temps joué pendant que les cartes sont désactivées ne compte plus ; avancement de la préparation des séries affiché (« 12 / 140 jeux ») ; images de cartes inutilisées supprimées.

## 0.9.14 — 02/11/2026

Images des cartes au même format (carré, bords retirés, icônes centrées, pixel art net)

- Images des cartes au même format : carré de 640 px, bords vides et fonds blancs retirés ; photos recadrées (vers le haut pour les personnages, boss et jaquettes), icônes et personnages détourés centrés avec une marge fixe sur un fond de leur couleur, pixel art agrandi sans flou. Les images déjà en cache sont retraitées en arrière-plan. Images des wikis Fandom téléchargées au format d'origine (elles étaient parfois refusées).

## 0.9.13 — 02/11/2026

Mode test des cartes : boosters illimités, dernière carte forcée, cartes gardées ou non

- Cartes : mode test « Boosters de test illimités » (Debug) — panneau sur la page Cartes pour ouvrir sans limite un booster général ou d'un jeu, avec dernière carte forcée (Rare, Épique, Légendaire, holo) et cartes gardées ou non ; X à la manette sans booster en attente.

## 0.9.12 — 02/11/2026

Cartes : séries complètes d'après les wikis (personnages, boss, armes, objets…), images centrées et nouvelle ouverture des boosters en tas à balayer

- Cartes : séries complètes d'après le wiki Fandom de chaque jeu (tous les personnages, boss, ennemis, armes, objets, pouvoirs, cartes du jeu ; 250 cartes au plus), les séries existantes sont complétées sans perdre de carte ; filtre par famille dans l'album (LT RT à la manette).
- Images des cartes entières et centrées, sur un fond flouté de la même image.
- Nouvelle ouverture des boosters : le paquet tremble et éclate, les cartes forment un tas qu'on balaie une à une ; les plus rares arrivent en dernier, avec rayons, étincelles et secousse ; récapitulatif en éventail.

## 0.9.11 — 02/11/2026

Cartes à collectionner (boosters, séries par jeu, Poussière, holos) au bureau et à la manette, et mises à jour détectées automatiquement

- Mises à jour détectées automatiquement : le dossier de publication est surveillé (nouvelle version annoncée en quelques secondes), relu au retour sur AppJeux et toutes les 15 minutes au lieu de 6 heures.
- Cartes à collectionner : une Série de cartes par jeu (scènes, artworks, personnages IGDB, jaquette), gagnées en ouvrant des boosters — une heure de jeu, booster du jour, jeu ajouté ou terminé, 10 h et 50 h, série complétée. Doublons recyclés en Poussière pour fabriquer les cartes manquantes, cartes holographiques, onglet Cartes au bureau et à la manette, section Cartes dans la fiche, réglage dans Paramètres › Général et outils de test dans Debug.

## 0.9.10 — 27/10/2026

Mode manette simplifie : sous-menus, accueil Switch, statistiques detaillees et telechargements avec relance et nettoyage de l historique.

- Mode manette : Options réparties en sous-menus, navigation sur une grille de catégories et retour conservant la sélection ; icônes pour Téléchargements, Statistiques et Options dans la barre supérieure.
- Accueil manette : rangée Nintendo Switch dédiée aux jeux de la Bibliothèque. Statistiques : X et A ouvrent les chiffres du jeu, sans action Jouer ni modification des favoris.
- Téléchargements : relance des transferts arrêtés ou non reprenables, commandes contextuelles et protection des doubles appuis ; nettoyage confirmé de l’historique sans supprimer les fichiers ni les jeux, sur bureau et à la manette.
- Fluidité manette : jaquettes limitées aux zones proches de la sélection, cartes mémorisées, fonds différés pendant les déplacements rapides et protection contre les réponses vidéo arrivant en retard.

## 0.9.9 — 27/10/2026

Transition plein ecran au lancement des jeux PC et Switch, avec visuels du jeu et sortie rapide ; filtres PC Grandes licences et AAA.

- Lancement PC et Nintendo Switch : écran plein écran aux visuels du jeu, fond animé discret et indicateur de chargement ; passage à une fenêtre de jeu visible et stable, avec contrôle propre à Eden.
- Transition quittable avec Échap, B / Retour ou Masquer sans arrêter le jeu ; accès aux fenêtres lors d’un démarrage lent, repli borné à trois minutes et respect d’Alt+Tab, des boîtes de dialogue et de la réduction des mouvements. Activation dans Paramètres › Général.

- Découvrir PC : filtres Grandes licences et AAA, sélection d’une licence dans le menu Filtres et tri Grandes licences en premier ; critères PC/Switch indépendants et sélection AAA distincte de la popularité d’une série.

## 0.9.8 — 27/10/2026

Jaquettes epurees avec icones de plateforme, progression des telechargements dans les fiches et textes redondants retires.

- Jaquettes : suppression du liseré de temps de jeu et remplacement des lettres de plateforme par des icônes PC ou Nintendo Switch.
- Téléchargements : progression directement dans la fiche, avec poids transféré, débit, temps restant et commandes compactes de pause, reprise et arrêt ; accès aux détails conservé.
- Interface allégée : retrait de « Jamais joué » sur les cartes sans session, des plateformes répétées sous les cartes de Découvrir et des doublons de date et de genres dans la fiche.

## 0.9.7 — 27/10/2026

Bibliotheque simplifiee : menus Ajouter, Affichage et actions, filtres repliables et collections.

- Bibliothèque : barre allégée, ajout PC/émulé regroupé, affichages dans un menu compact et actions secondaires dans « … » ; retrait du poids total et du nombre de dossiers de l’en-tête.
- Filtres rangés en sections repliables avec collections et pastilles actives ; le système PC/Switch n’est plus dupliqué dans les filtres et reste sélectionné après effacement des autres critères. Menus accessibles au clavier.

## 0.9.6 — 27/10/2026

Decouvrir Switch epure, descriptions structurees (Steam FR ou IGDB) et jaquettes plus compactes.

- Découvrir : retrait de l’édition des fiches Switch (réservée aux jeux de la Bibliothèque), du bandeau de téléchargement, du texte de destination et du compteur redondant ; poids dans les statistiques de la fiche, suivi des transferts dans Téléchargements.
- Descriptions Switch mises en valeur et structurées ; description française Steam à la demande sur correspondance IGDB confirmée, sinon texte IGDB avec section histoire.
- Jaquettes Switch plus compactes avec rognage léger et coins masqués pour éviter les bordures qui dépassent.

## 0.9.5 — 27/10/2026

Fiches Switch : choix manuel IGDB et visuels SteamGridDB ; panneau de telechargement simplifie avec poids et progression.

- Fiches Switch de Découvrir : choix manuel d’une fiche IGDB Nintendo Switch et des jaquettes, bannières et logos fixes SteamGridDB ; images en cache local et choix protégés des actualisations automatiques.
- Fiches de téléchargement : suppression du nom du fichier et du bouton Télécharger en double dans le petit panneau ; conservation du poids et de la progression, choix des fichiers depuis l’action principale.

## 0.9.4 — 27/10/2026

Suppression des prix et promotions, filtres PC et Switch separes, grandes licences Switch et telechargements directement dans le dossier Eden.

- Suppression des prix, promotions, tris commerciaux et alertes de prix, y compris en mode manette ; nettoyage des anciennes données de prix dans le cache.
- Découvrir : onglets PC et Switch avec filtres indépendants et recherche/tri mémorisés ; filtres Switch Grandes licences, Nintendo, LEGO, Mario, Zelda, Pokémon et exclusivités confirmées par IGDB.
- Téléchargements Switch dirigés vers le premier dossier de jeux Switch d’Émulation : NSP/XCI directement dans le dossier Eden, archives extraites dans un sous-dossier par jeu, puis import automatique dans la Bibliothèque.

## 0.9.3 — 27/10/2026

Fiches Switch : jaquettes, fonds et logos SteamGridDB, videos Steam et lecteur YouTube integre.

- Fiches Switch : SteamGridDB prioritaire pour les jaquettes, fonds et logos ; récupération des vidéos Steam sur correspondance IGDB confirmée et lecture YouTube intégrée dans Médias. Migration du cache pour réévaluer les anciennes fiches immédiatement.

## 0.9.2 — 26/10/2026

Enrichissement IGDB des fiches Switch : titres, jaquettes, fonds, descriptions, captures et videos avec cache persistant.

- Catalogue Switch : enrichissement IGDB des titres, jaquettes, fonds, descriptions, captures et bandes-annonces ; recherche limitée à Nintendo Switch et cache persistant.

## 0.9.1 — 26/10/2026

Catalogue Nintendo Switch NX Archive dans Decouvrir, telechargement depuis les fiches et import dans la bibliotheque.

## 0.9.0 — 26/10/2026

Émulation Nintendo Switch avec Eden : jeux NSP/XCI dans la Bibliothèque, filtre PC / Nintendo Switch, Paramètres › Émulation, lancement direct en plein écran (aussi à la manette) et Temps de jeu suivi.

- Émulation Nintendo Switch avec Eden : les jeux NSP et XCI rejoignent la Bibliothèque (Fiche IGDB, jaquette, favoris, collections, Temps de jeu), filtre Système « PC / Nintendo Switch », pastille Switch sur les jaquettes.
- Paramètres › Émulation : détection d'Eden (ou choix de son exécutable, vérifié), test de lancement, dossiers de jeux (scan récursif ou non, au démarrage), plein écran, fermeture d'Eden après le jeu, bilan du dernier scan.
- « Ajouter un jeu émulé » dans la Bibliothèque. Les mises à jour et DLC sont reconnus et écartés ; doublons évités par l'identifiant de titre ; un fichier déplacé est retrouvé au scan. Aucun fichier n'est copié, déplacé ni supprimé.
- Lancement direct `eden.exe -f -g <jeu>` (sans shell), aussi à la manette en mode manette : le Temps de jeu compte dès que le jeu est affiché et s'arrête quand il est quitté, même si Eden reste ouvert ; retour automatique dans AppJeux. Un Eden déjà ouvert n'est jamais fermé.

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

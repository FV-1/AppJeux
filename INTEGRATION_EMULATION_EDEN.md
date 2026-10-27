# PROMPT CLAUDE CODE — Intégration d'Eden et architecture multi-émulateurs dans mon launcher Electron

## 1. Contexte du projet

Tu travailles sur mon application desktop existante, développée avec **Electron, React et Node.js**.

Il s'agit d'un launcher de jeux vidéo avec une bibliothèque unifiée et un mode Big Picture utilisable entièrement à la manette.

**Ta mission est d'implémenter directement dans le projet un système d'émulation complet, évolutif et sécurisé, en commençant par l'émulateur Nintendo Switch Eden.**

Il ne faut pas créer une nouvelle application ni reconstruire les fonctionnalités déjà présentes.

### Fonctionnalités déjà présentes dans mon launcher

- Bibliothèque de jeux PC.
- Importation de jeux externes.
- Jaquettes, descriptions et métadonnées.
- Recherche, filtres et tri.
- Favoris et collections.
- Fiches détaillées des jeux.
- Historique des jeux récemment lancés.
- Détection des jeux installés.
- Lancement des exécutables.
- Suivi du temps de jeu et des sessions.
- Mode Big Picture plein écran.
- Navigation entièrement à la manette.
- Compatibilité DualSense et autres manettes.
- Gestion du focus et du défilement.
- Support des vibrations et des sons d'interface.
- Personnalisation des thèmes.

Inspecte d'abord le code pour vérifier leur implémentation réelle et identifier les fonctions et composants réutilisables.

**Règle fondamentale : aucune régression sur les fonctionnalités existantes.**

---

## 2. Première phase obligatoire : audit du projet

Avant de modifier le code, analyse l'ensemble du projet.

Identifie :

1. L'architecture Electron (main, preload, renderer).
2. Les composants React de la bibliothèque.
3. La structure des fiches de jeux.
4. Le système de stockage des données.
5. Le système existant d'importation de jeux externes.
6. Le mécanisme de lancement des exécutables.
7. Le système de suivi du temps de jeu.
8. Les mécanismes d'IPC.
9. Le système de navigation Big Picture.
10. La gestion des manettes.
11. Les outils de récupération des jaquettes et métadonnées.
12. Le système de paramètres et de préférences.
13. Les tests et outils de build existants.

Détermine comment intégrer l'émulation à l'architecture actuelle avec le minimum de duplication.

Présente brièvement ton diagnostic et tes décisions techniques, puis passe à l'implémentation sans attendre une validation, sauf si une action destructive ou un blocage réel nécessite mon intervention.

---

## 3. Architecture multi-émulateurs

Je souhaite une architecture extensible.

Eden sera le premier émulateur pris en charge, mais je veux pouvoir ajouter ultérieurement :

- Dolphin (GameCube / Wii).
- PCSX2 (PlayStation 2).
- Cemu (Wii U).
- RetroArch (plusieurs plateformes).
- D'autres émulateurs.

Ne développe pas immédiatement les intégrations complètes de ces autres émulateurs.

Crée seulement les abstractions qui permettront de les ajouter facilement.

### Architecture conceptuelle

```text
Launcher Electron
│
├── Bibliothèque unifiée
│   ├── Jeux PC
│   └── Jeux émulés
│       └── Nintendo Switch
│
├── Gestionnaire d'émulation
│   ├── Registre des émulateurs
│   ├── Détection des installations
│   ├── Gestion des plateformes
│   ├── Importation des jeux
│   ├── Construction des commandes
│   └── Gestion des sessions
│
└── Adaptateurs
    ├── Eden (implémenter)
    ├── Dolphin (futur)
    ├── PCSX2 (futur)
    └── Autres (futur)
```

Utilise les conventions techniques et la structure de dossiers déjà employées par mon projet.

Évite les abstractions excessives et les dépendances inutiles.

### Interface d'un adaptateur

Prévois un contrat comparable à :

```ts
interface EmulatorAdapter {
  id: string;
  name: string;
  supportedPlatforms: string[];

  detectInstallation(): Promise<string | null>;

  validateExecutable(path: string): Promise<boolean>;

  buildLaunchCommand(gamePath: string): {
    executable: string;
    args: string[];
    cwd?: string;
  };
}
```

Tu peux adapter ce contrat aux besoins réels du projet.

La gestion des processus, des sessions, des erreurs et du temps de jeu doit être centralisée plutôt que dupliquée dans chaque adaptateur.

---

## 4. Intégration de l'émulateur Eden

### Détection de l'installation

Le launcher doit rechercher Eden dans les emplacements courants, notamment :

```text
C:\Emulation\Eden\eden.exe
```

Mais ne suppose pas que ce chemin existe sur toutes les machines.

Prévois :

- Détection automatique.
- Recherche dans les emplacements configurés.
- Sélection manuelle de l'exécutable.
- Vérification de son existence.
- Vérification qu'il s'agit bien d'un exécutable valide.
- Sauvegarde du chemin dans les paramètres.
- Possibilité de modifier le chemin ultérieurement.
- Gestion d'une installation déplacée ou supprimée.

N'effectue pas de recherche récursive coûteuse sur tous les disques.

### Lancement direct

Eden prend en charge le lancement direct d'un jeu via ses arguments de ligne de commande. Vérifie leur comportement sur la version installée avant de finaliser l'intégration.

Commande cible :

```powershell
eden.exe -f -g "C:\Chemin\MonJeu.xci"
```

Utilise `child_process.spawn()` depuis le processus principal Electron.

Important :

- Ne passe jamais la commande complète dans un shell.
- Utilise `shell: false`.
- Passe les arguments sous forme de tableau.
- Gère les chemins contenant des espaces et des caractères Unicode.
- Vérifie le chemin de l'émulateur.
- Vérifie le fichier de jeu.
- Gère les erreurs de démarrage.
- Empêche les lancements accidentels multiples.
- Ne lance jamais de commande arbitraire fournie par le renderer.

Le jeu doit pouvoir démarrer directement en plein écran.

---

## 5. Bibliothèque unifiée PC + Switch

Les jeux Nintendo Switch doivent apparaître dans la bibliothèque existante, aux côtés des jeux PC.

Je ne souhaite pas créer deux bibliothèques complètement indépendantes.

### Métadonnées

Étends le modèle de jeu existant avec les attributs nécessaires, par exemple :

```ts
interface EmulatedGameData {
  platform: "nintendo-switch";
  emulatorId: "eden";
  gameFilePath: string;
  gameVersion?: string;
  titleId?: string;
}
```

N'impose pas ce modèle si le stockage existant propose une solution plus cohérente.

Un jeu doit pouvoir conserver toutes ses fonctionnalités actuelles :

- Jaquette.
- Description.
- Favori.
- Collection.
- Historique de lancement.
- Temps de jeu.
- Nombre de sessions.
- Date de dernière utilisation.
- Recherche et tri.
- Affichage en Big Picture.

### Identification des jeux

Utilise des identifiants internes stables.

Ne repose pas uniquement sur le nom du fichier, qui peut changer.

Si Eden ou un outil disponible permet d'extraire un identifiant de titre fiable, utilise-le après validation.

Sinon, définis une stratégie déterministe de suivi des fichiers, des doublons et des changements de chemin.

Évite de créer plusieurs entrées correspondant au même jeu lorsque cela peut être identifié de manière fiable.

---

## 6. Importation automatique et manuelle

Je veux les deux méthodes.

### A. Importation automatique

Ajouter un écran permettant de configurer plusieurs dossiers.

Exemple :

```text
C:\Emulation\Switch\Games
D:\Nintendo Switch
E:\Mes Jeux\Switch
```

Le launcher doit :

1. Parcourir les dossiers sélectionnés.
2. Détecter les extensions `.NSP` et `.XCI`.
3. Ignorer les formats non pris en charge.
4. Valider les fichiers avant importation.
5. Identifier les doublons.
6. Ajouter les nouveaux jeux.
7. Conserver les métadonnées existantes.
8. Afficher un bilan de l'importation.

La recherche récursive doit être configurable.

Effectue les opérations de scan côté Node.js, sans bloquer le renderer.

Prévois une protection contre les boucles de liens symboliques et les dossiers inaccessibles.

### B. Importation manuelle

Ajouter un bouton :

**Ajouter un jeu émulé**

L'utilisateur pourra :

1. Choisir la plateforme Nintendo Switch.
2. Sélectionner un fichier NSP ou XCI.
3. Associer Eden.
4. Corriger le nom du jeu.
5. Choisir une jaquette.
6. Valider l'importation.

### Comportement des fichiers

Ne copie pas systématiquement les fichiers de jeux dans un autre dossier.

Par défaut, conserve une référence vers leur emplacement.

Ne déplace, ne modifie et ne supprime jamais un fichier original pendant un scan.

Lorsqu'un fichier devient introuvable, affiche un statut explicite et propose de retrouver son emplacement.

Ne traite pas automatiquement tous les fichiers NSP comme des jeux de base : certains correspondent à des mises à jour ou à des contenus additionnels.

---

## 7. Jaquettes et métadonnées

Réutilise le système de métadonnées existant.

L'objectif est qu'un jeu Switch possède une fiche aussi complète qu'un jeu PC.

### Informations souhaitées

- Nom du jeu.
- Plateforme.
- Jaquette.
- Image de fond, si disponible.
- Description.
- Genre.
- Date de sortie.
- Version du jeu, lorsqu'elle est identifiable.
- Temps de jeu.
- Dernière utilisation.
- Statut du fichier local.

Ne télécharge pas automatiquement des métadonnées depuis des sources inconnues.

Réutilise les fournisseurs déjà intégrés au launcher, s'ils autorisent ces usages.

Prévois une modification manuelle des informations.

Si la récupération automatique échoue, le jeu doit rester importable et utilisable.

---

## 8. Interface utilisateur

Je souhaite conserver le style visuel actuel.

Ne reconstruis pas entièrement la bibliothèque.

### Filtres de plateforme

Ajoute un filtre :

```text
Tous les jeux
PC
Nintendo Switch
```

L'architecture doit permettre d'ajouter d'autres plateformes ultérieurement.

### Cartes de jeux

Chaque jeu Switch affiche :

- Sa jaquette.
- Son titre.
- Un indicateur Nintendo Switch discret.
- Son état de disponibilité.
- Ses informations habituelles.

### Fiche détaillée

La fiche d'un jeu Switch doit comporter un bouton principal :

**Jouer**

Et si nécessaire :

- Ouvrir le dossier du jeu.
- Configurer l'émulateur.
- Modifier les métadonnées.
- Retirer de la bibliothèque.
- Voir les statistiques.

La suppression d'une entrée ne doit jamais supprimer le fichier NSP/XCI d'origine sans une action explicite et distincte.

---

## 9. Mode Big Picture et DualSense

C'est une priorité très importante.

Mon launcher possède déjà un mode Big Picture compatible manette.

L'intégration des jeux émulés doit fonctionner intégralement sans clavier ni souris.

### Flux attendu

```text
Big Picture
    ↓
Sélection du jeu Switch
    ↓
Bouton A / Croix
    ↓
Lancement d'Eden
    ↓
Jeu en plein écran
    ↓
Fermeture du jeu
    ↓
Retour au Big Picture
    ↓
Focus restauré sur la même carte
```

### Exigences

- Ne pas casser la navigation D-pad ou stick.
- Ne pas perdre la sélection du jeu.
- Ne pas réinitialiser le scroll de la bibliothèque.
- Restaurer le focus du launcher après la fermeture d'Eden.
- Conserver le mode plein écran.
- Éviter les fenêtres parasites.
- Afficher les erreurs dans une interface navigable à la manette.

### DualSense

Ne développe pas immédiatement un remplaçant de DS4Windows.

Utilise d'abord la configuration des contrôles d'Eden.

Le launcher ne doit pas intercepter les touches de la manette pendant une session de jeu au risque de provoquer des doubles actions.

Réutilise la logique de suspension et de reprise des contrôles existante, si elle est disponible.

Le tout doit rester compatible avec une utilisation future via Sunshine et Moonlight.

---

## 10. Gestion robuste du cycle de vie d'un jeu

C'est l'un des points les plus importants du développement.

Une session de jeu doit posséder un état explicite :

```text
idle
  ↓
starting
  ↓
running
  ↓
stopping
  ↓
completed
```

Prévois également les états d'échec.

### Cas à gérer

- Jeu lancé correctement.
- Eden introuvable.
- Fichier NSP/XCI introuvable.
- Eden déjà ouvert.
- Lancement refusé.
- Eden se ferme immédiatement.
- Le jeu se termine normalement.
- L'utilisateur ferme uniquement le jeu mais laisse Eden ouvert.
- Le processus Eden plante.
- Le launcher redémarre pendant une session.
- Plusieurs clics sur Jouer.
- Le processus lancé crée éventuellement des processus enfants.

Ne suppose pas que la fermeture du processus parent correspond toujours à la fin du jeu.

Vérifie le comportement réel d'Eden.

Si l'émulateur reste ouvert après la fermeture d'un jeu, prévois un mécanisme fiable pour détecter la fin de la session ou une stratégie explicite de gestion de cette limite.

Ne tue jamais brutalement un processus Eden qui était déjà utilisé par l'utilisateur avant le lancement, sauf demande explicite.

---

## 11. Suivi du temps de jeu

Réutilise mon système existant de suivi des sessions.

Je souhaite que les statistiques des jeux Switch fonctionnent comme celles des jeux PC.

### Informations à conserver

```text
Jeu
Date de lancement
Date de fin
Durée de session
Temps de jeu total
Nombre de sessions
Dernière utilisation
```

### Contraintes

Le chronomètre doit démarrer lorsque le lancement est effectivement confirmé.

Il doit s'arrêter lorsque la session de jeu est réellement terminée, pas simplement lorsque le launcher perd le focus.

Ne comptabilise pas une tentative de lancement échouée comme une session jouée.

Évite les doubles comptages.

Préserve les statistiques existantes en cas de migration du modèle de données.

Prévois la récupération propre des sessions interrompues après un crash du launcher, sans inventer une durée de jeu non observée.

---

## 12. Paramètres des émulateurs

Ajoute une section :

**Paramètres → Émulation**

Je souhaite y retrouver :

### Émulateurs installés

Exemple :

```text
Nintendo Switch
Émulateur : Eden
Statut : Détecté
Chemin : C:\Emulation\Eden\eden.exe

[Modifier le chemin]
[Test de lancement]
```

### Dossiers de jeux

- Liste des dossiers configurés.
- Ajout et suppression de dossiers.
- Scan manuel.
- Option de scan au démarrage.
- Affichage du dernier scan.
- Affichage des erreurs.

### Options de lancement

- Plein écran activé par défaut.
- Préférences globales.
- Possibilité d'options spécifiques par jeu à l'avenir.

Ne duplique pas toute l'interface de configuration graphique d'Eden dans mon launcher.

Eden reste responsable de son propre rendu, de ses paramètres graphiques, de ses sauvegardes, de son firmware et de ses contrôles.

---

## 13. Sécurité Electron

Le système d'émulation doit respecter les bonnes pratiques de sécurité.

### Processus principal

Les opérations suivantes doivent se faire côté Electron main :

- Accès au système de fichiers.
- Détection d'exécutables.
- Scan des dossiers.
- Validation des chemins.
- Lancement des processus.
- Surveillance des processus.

### Renderer React

Le renderer ne doit jamais avoir un accès direct à Node.js ni pouvoir lancer des commandes arbitraires.

Utilise l'architecture IPC sécurisée existante.

Si nécessaire, expose uniquement des fonctions contrôlées depuis le preload.

### Protections

- `contextIsolation` activé.
- `nodeIntegration` désactivé.
- Validation des paramètres IPC.
- Liste explicite des actions autorisées.
- Aucun usage de `exec()` avec une commande construite à partir de saisies utilisateur.
- Pas de `shell: true`.
- Pas de chargement de scripts depuis des fichiers de jeux.
- Pas d'exécution automatique des fichiers importés.
- Pas de privilèges administrateur demandés inutilement.
- Aucun téléchargement automatique de jeux, firmware ou clés.
- Aucun accès ni aucune transmission des fichiers `prod.keys` ou `title.keys`.

Les fichiers de jeux doivent être considérés comme des entrées non fiables.

L'importateur doit rester robuste face aux noms malformés, aux fichiers corrompus et aux tailles anormales.

---

## 14. Gestion des erreurs

Je veux des messages compréhensibles pour l'utilisateur.

Exemples :

**Émulateur introuvable**

> Eden n'a pas été trouvé sur cet ordinateur. Sélectionnez son emplacement dans les paramètres d'émulation.

**Jeu déplacé**

> Le fichier du jeu est introuvable. Voulez-vous rechercher son nouvel emplacement ?

**Erreur de lancement**

> Impossible de démarrer le jeu avec Eden. Consultez les détails de l'erreur.

Les erreurs techniques détaillées doivent également être enregistrées dans le système de logs existant, sans exposer de données sensibles.

---

## 15. Tests obligatoires

Après implémentation, effectue les tests possibles dans l'environnement du projet.

### Importation

- Ajouter un fichier XCI.
- Ajouter un fichier NSP.
- Scanner un dossier.
- Scanner plusieurs dossiers.
- Détecter un doublon.
- Gérer un fichier déplacé.
- Gérer un fichier inaccessible.
- Ignorer un fichier non pris en charge.

### Lancement

- Lancer un jeu avec Eden.
- Vérifier le passage des arguments.
- Vérifier les chemins contenant des espaces.
- Vérifier le mode plein écran.
- Vérifier le comportement lorsque Eden est absent.
- Vérifier le comportement lorsque Eden est déjà ouvert.
- Vérifier la gestion d'une fermeture anormale.

### Big Picture

- Lancer un jeu uniquement à la manette.
- Restaurer le focus après fermeture.
- Conserver la carte sélectionnée.
- Conserver le défilement.
- Vérifier les interactions DualSense.
- Vérifier qu'aucun événement de manette ne déclenche d'action parasite pendant le jeu.

### Statistiques

- Démarrage d'une session.
- Fin d'une session.
- Mise à jour du temps de jeu.
- Mise à jour du nombre de sessions.
- Absence de double comptage.
- Gestion d'un lancement échoué.
- Gestion d'un crash.

### Régressions

Vérifie que les jeux PC existants peuvent toujours être :

- Affichés.
- Filtrés.
- Lancés.
- Ajoutés aux favoris.
- Ajoutés aux collections.
- Comptabilisés dans les statistiques.

Ajoute des tests automatisés lorsque l'architecture le permet.

Ne prétends pas avoir validé des tests matériels ou graphiques si l'environnement ne permet pas de les exécuter.

---

## 16. Ordre d'implémentation

Procède dans cet ordre :

**Phase A — Analyse**

Inspecter le code, comprendre le stockage, l'importation, le lancement, les statistiques et Big Picture.

**Phase B — Architecture**

Créer le registre des émulateurs, l'adaptateur Eden et les extensions minimales du modèle de données.

**Phase C — Importation**

Implémenter le scan des dossiers et l'ajout manuel NSP/XCI.

**Phase D — Bibliothèque**

Ajouter les jeux émulés à la bibliothèque existante et intégrer les filtres de plateforme.

**Phase E — Lancement**

Implémenter le démarrage direct avec Eden et la surveillance des sessions.

**Phase F — Big Picture**

Intégrer le lancement à la manette, la suspension des contrôles et le retour du focus.

**Phase G — Statistiques**

Brancher les jeux émulés sur le suivi des sessions existant.

**Phase H — Paramètres**

Ajouter la configuration des émulateurs et des dossiers.

**Phase I — Tests et corrections**

Exécuter les tests disponibles, corriger les problèmes et vérifier les non-régressions.

---

## 17. Contraintes de développement

Respecte absolument ces règles :

1. Ne supprime aucune fonctionnalité existante.
2. Ne réécris pas le launcher de zéro.
3. Réutilise les composants React existants.
4. Réutilise le stockage actuel autant que possible.
5. Ne crée pas une seconde base de données inutile.
6. Conserve les préférences utilisateur.
7. Prévois des migrations de données réversibles ou sauvegardées.
8. Ne modifie pas le firmware ou les clés d'Eden.
9. N'intègre aucune ROM commerciale, aucun jeu ni aucune clé dans le dépôt.
10. Ne télécharge pas automatiquement de contenus propriétaires.
11. N'installe pas d'émulateurs supplémentaires sans demande.
12. Évite toute dépendance importante non justifiée.
13. Adapte le code aux conventions existantes.
14. Fournis des erreurs exploitables et des logs utiles.
15. Exécute réellement les vérifications possibles.
16. Ne simule pas une réussite lorsque le test réel n'a pas été effectué.

---

## 18. Résultat final attendu

Je veux pouvoir :

1. Lancer mon launcher Electron.
2. Ouvrir les paramètres d'émulation.
3. Faire détecter Eden automatiquement ou sélectionner son exécutable.
4. Ajouter mon dossier de jeux Switch.
5. Voir apparaître les jeux NSP/XCI dans ma bibliothèque.
6. Retrouver leurs jaquettes et métadonnées.
7. Les filtrer par plateforme.
8. Ouvrir leurs fiches détaillées.
9. Lancer un jeu Switch directement depuis le bouton Jouer.
10. Jouer en plein écran avec ma DualSense.
11. Fermer le jeu et revenir automatiquement au Big Picture.
12. Retrouver la sélection précédente.
13. Consulter mon temps de jeu et mes sessions.
14. Continuer à utiliser normalement tous mes jeux PC.

La solution doit être utilisable aussi bien à la souris qu'entièrement à la manette.

**Critère de réussite principal : Super Mario Bros. Wonder doit pouvoir être lancé depuis ma bibliothèque Electron avec Eden, puis permettre un retour propre à mon launcher Big Picture après la session.**

Travaille directement dans le dépôt existant.

À la fin, fournis :

- Un résumé des fonctionnalités implémentées.
- La liste des fichiers créés ou modifiés.
- Les éventuelles migrations réalisées.
- Les tests exécutés et leurs résultats.
- Les limitations réelles restantes.
- Une courte procédure de validation manuelle sur Windows 11.

Commence par inspecter le projet, puis implémente la solution.
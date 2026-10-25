# État des liens du catalogue — 20 octobre 2026

Analyse locale de [liens_extraits_clean.json](../../data/liens_extraits_clean.json), comparée à [decouvrir-titres.json](../../data/decouvrir-titres.json) et à la normalisation des titres employée par l’application.

Cette analyse vérifie les données et les formats d’URL. Elle ne teste pas la disponibilité actuelle des fichiers chez les hébergeurs. Aucun lien n’est déclaré expiré sur cette seule base. Le JSON n’a pas été modifié et aucun build n’a été lancé.

## Bilan

| Catégorie | Nombre d’entrées |
|---|---:|
| Entrées totales | 860 |
| Jeux nommés distincts | 858 |
| GoFile avec liens directs et fichiers recensés | 378 |
| MEGA avec URL de partage complète, clé et fichiers recensés | 465 |
| Jeux avec seulement un lien Clictune, sans hébergeur extrait | 14 |
| Dépôt GoFile connu mais aucun fichier recensé | 1 |
| Entrées sans titre et sans aucun lien | 2 |

Les 465 entrées MEGA n’ont pas de **directDownloadUrl**, ce qui est normal pour le fonctionnement actuel : l’application utilise leur URL MEGA et sa clé. Un champ de lien direct vide n’est donc pas, à lui seul, un lien manquant.

Au total, 843 jeux ont les informations de téléchargement attendues dans ce JSON. Les fichiers recensés sont au nombre de 860, certains jeux étant découpés en plusieurs parties.

## Jeux sans lien d’hébergeur exploitable dans le JSON

Ces 14 jeux ont un lien Clictune, mais **hosterUrl** et **directDownloadUrl** sont vides, **fichiers** est vide et **statut** vaut **echec**. L’erreur enregistrée indique que l’extraction n’a pas retrouvé de lien GoFile ou MEGA valide ; cela ne prouve pas que les fichiers ont été supprimés.

| ID | Jeu | Lien intermédiaire conservé |
|---|---|---|
| 738 | Backrooms Escape Together | [Clictune](https://www.clictune.com/mBdN) |
| 834 | Beast of Reincarnation | [Clictune](https://www.clictune.com/naIK) |
| 297 | Dark Souls II | [Clictune](https://www.clictune.com/n4Gf) |
| 203 | Goat Simulator Remastered | [Clictune](https://www.clictune.com/mE2v) |
| 410 | Insurmountable | [Clictune](https://www.clictune.com/mB2q) |
| 579 | KinitoPET | [Clictune](https://www.clictune.com/mBco) |
| 577 | Left 4 Dead 2 | [Clictune](https://www.clictune.com/mBez) |
| 719 | Mass Effect Legendary Edition | [Clictune](https://www.clictune.com/lOPx) |
| 848 | Shift At Midnight | [Clictune](https://www.clictune.com/nvhn) |
| 727 | SILENT HILL f | [Clictune](https://www.clictune.com/n51n) |
| 550 | Supermarket Simulator | [Clictune](https://www.clictune.com/mBbY) |
| 193 | The Breeding The Fog | [Clictune](https://www.clictune.com/mB0h) |
| 425 | The Long Drive | [Clictune](https://www.clictune.com/mB0V) |
| 689 | Tomb Raider I-III Remastered | [Clictune](https://www.clictune.com/mBd0) |

## Dépôt présent, liste de fichiers absente

- **FANTASY LIFE i : La voleuse de temps : Édition améliorée (Deluxe digitale)** — ID 752 : [Clictune](https://www.clictune.com/osUR), [dépôt GoFile](https://api.gofile.io/contents/4nFS27O4?page=1&pageSize=100&sortField=name&sortDirection=1). Le JSON contient **fichiers: []** et aucun lien direct, malgré **statut: capture_terminee**. Erreur enregistrée : « Dépôt Gofile détecté, mais aucune liste de fichiers exploitable n'a été observée dans les réponses API. »

L’application crée ses sources à partir de **fichiers** : cette entrée ne produit donc aucun bouton de téléchargement utilisable tant que ses fichiers ne sont pas recensés.

## Entrées vides

- **ID 852** : titre vide, aucun Clictune, aucun hébergeur, aucun fichier. Erreur : « Champ downloadUrl/url absent du catalogue ».
- **ID 853** : titre vide, aucun Clictune, aucun hébergeur, aucun fichier. Erreur : « Champ downloadUrl/url absent du catalogue ».

## Association des noms dans Découvrir

17 titres de Découvrir ne correspondent à aucun nom du JSON, même après la normalisation actuellement utilisée. Parmi eux, **16 ont pourtant des fichiers et des liens** ; l’encodage du nom suffit à empêcher leur association par le code actuel. FANTASY LIFE i cumule le nom mal encodé et la liste de fichiers vide.

| ID | Jeu concerné | État des liens dans le JSON |
|---|---|---|
| 117 | theHunter Call of the Wild™ | gofile : fichiers et lien présents |
| 188 | The Witcher 3: Wild Hunt — Remastered | gofile : fichiers et lien présents |
| 316 | Soldats Inconnus Mémoires de la Grande Guerre | mega : fichiers et lien présents |
| 392 | Internet Café Simulator 2 | mega : fichiers et lien présents |
| 477 | Please, Don't Touch Anything | mega : fichiers et lien présents |
| 496 | Grand Theft Auto: The Trilogy – The Definitive Edition | gofile : fichiers et lien présents |
| 752 | FANTASY LIFE i : La voleuse de temps : Édition améliorée (Deluxe digitale) | GoFile présent, aucun fichier recensé |
| 757 | Steep™ | gofile : fichiers et lien présents |
| 764 | Call of Duty Modern Warfare® II | gofile : fichiers et lien présents |
| 784 | Tom Clancy's Splinter Cell Blacklist | gofile : fichiers et lien présents |
| 797 | Rise of the Tomb Raider™ | gofile : fichiers et lien présents |
| 828 | Ore Factory Squad ⛏️ | mega : fichiers et lien présents |
| 831 | Assassin's Creed Shadows | gofile : fichiers et lien présents |
| 835 | Avatar: Frontiers of Pandora™ | gofile : fichiers et lien présents |
| 842 | NieR:Automata™ | gofile : fichiers et lien présents |
| 849 | Fears to Fathom® - Scratch Creek | gofile : fichiers et lien présents |
| 859 | Need for Speed™ Most Wanted | mega : fichiers et lien présents |

Avec les titres actuels et le code d’association actuel, **31 des 858 jeux de Découvrir n’ont pas de source associée** : 15 ont des données incomplètes, auxquels s’ajoutent 16 noms mal encodés avec liens présents. Il s’agit d’un constat sur les données et le code, sans contrôle visuel de chaque fiche.

## Priorités de remise en état

1. Corriger l’encodage des noms pour rattacher les 16 jeux ayant déjà des liens à leur fiche Découvrir.
2. Récupérer les fichiers de FANTASY LIFE i et corriger son statut de capture.
3. Reprendre les 14 liens Clictune dont l’hébergeur n’a pas été extrait.
4. Identifier ou retirer les entrées vides 852 et 853.

Empreinte SHA-256 du JSON analysé : 145631be32ff31e45b27a3a3343dbb1419d1a4861c9582ef83a39260969cec65.

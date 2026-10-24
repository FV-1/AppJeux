# Tests réels GoFile et MEGA

Comparaisons sur le même PC, un transfert à la fois pour les mesures retenues.
Aucun fichier exécuté ou extrait, aucun build. Les paramètres réseau et le serveur
peuvent varier entre essais ; ces chiffres ne garantissent pas les performances futures.

## MEGA

Fichier du catalogue : Poly Bridge 2. Même préfixe déchiffré de 32 Mio téléchargé à chaque essai.
Avant : quatre connexions et paramètres de blocs par défaut de megajs.
Après : huit connexions, blocs de 1 à 4 Mio. Mesure du flux vers un calcul SHA-256 en mémoire,
sans écriture disque. Les temps incluent les requêtes de préparation du transfert,
mais pas le chargement initial des attributs.

| Paire | Avant | Après |
| --- | ---: | ---: |
| 1 | 28,794 s | 3,848 s |
| 2 (ordre inversé) | 29,814 s | 3,333 s |

Moyennes : 29,304 s et 3,5905 s. Débit : 1,092 et 8,912 Mio/s.
Gain de débit : environ +716 %, soit 87,7 % de temps en moins.
Ce résultat concerne les premiers 32 Mio, pas une archive entière ni le débit stabilisé
sur plusieurs gigaoctets. L'égalité des SHA-256 est vérifiée entre essais ; le MAC de
fichier complet MEGA ne peut pas être vérifié sur un préfixe.

Une troisième paire (30,286 s / 12,291 s) est exclue : chevauchement avec le début du test GoFile.
Données brutes : `benchmark-mega.json`. Script : `scripts/benchmark-mega.cjs`.

## GoFile

La requête directe sans session renvoyait du HTML. Après préparation de la page dans
une session Electron isolée, les deux liens sondés acceptent les plages (HTTP 206).
Comparaison du fichier complet Paddle Paddle Paddle : 192 585 465 octets, environ 183,7 Mio.
Avant : ParallelDownloading désactivé ; après : activé. Même moteur Electron installé.
Le chronomètre commence après la préparation de session et s'arrête à la fin du transfert.

| Paire retenue | Avant | Après |
| --- | ---: | ---: |
| 2 (après puis avant) | 13,263 s | 19,020 s |
| 3 (avant puis après) | 13,243 s | 22,682 s |

Moyennes : 13,253 s et 20,851 s. Débit : environ 13,86 et 8,81 Mio/s.
Débit inférieur de 36,4 % avec l'option ; durée supérieure de 57,3 %.
Les six téléchargements complets ont le même SHA-256 :
`2f8da81d3726c092e3d4687d1f1fda08c4151c8de998aaa59c8a38d7b0e7150f`.
La première paire (15,719 s / 20,332 s) est exclue car son premier transfert a chevauché MEGA.
Les observations webRequest ne montrent aucune requête de téléchargement : elles ne permettent
pas de conclure au nombre de connexions réellement employées sur GoFile.
Les fichiers temporaires des transferts réussis ont été supprimés après calcul de leur empreinte.
Sorties : `.checks-downloads/gofile-*-before.log` et `gofile-*-after.log`.
Script : `scripts/check-parallel-download.cjs --gofile`, ajouter `--baseline` pour avant.

## Décision appliquée

Conserver les nouveaux paramètres MEGA. Retirer l'activation globale de ParallelDownloading
dans l'application : les tests GoFile ne montrent aucun bénéfice et montrent une régression
sur le fichier retenu. Le gain local de +191 % documenté précédemment ne représente donc
pas les résultats réels de GoFile.

## Nouvelles mesures du 23/10/2026

### Plafond de la ligne

Fichier de test Hetzner (`fsn1-speed.hetzner.com/1GB.bin`), 12 s par mesure, sans écriture disque :
23,7 Mo/s avec 1 connexion, 23,5 Mo/s avec 4. Le plafond de la connexion Internet est donc
d'environ 24 Mo/s (à peu près 200 Mbit/s).

### GoFile avec plusieurs connexions

Low-Budget Repairs (13,49 Go), session Electron préparée comme dans l'appli (cookie `accountToken`),
plages de 400 Mio différentes par connexion, 20 s par mesure, sans écriture disque.

| Connexions | Débit | Réponses |
| ---: | ---: | --- |
| 1 | 25,6 Mo/s | 206 |
| 4 | 24,8 Mo/s | 206 |
| 8 | 24,8 Mo/s | 206 et 429 (trop de requêtes) |

Une seule connexion atteint déjà le plafond de la ligne. Plusieurs connexions n'apportent rien et,
à 8, GoFile commence à refuser des requêtes. **Pas de changement pour GoFile** : le téléchargement
reste sur une connexion.

### MEGA : 8, 16, 24 et 32 connexions

Poly Bridge 2, préfixe de 128 Mio (plus long que les 32 Mio précédents, pour approcher le débit
stabilisé), flux compté en mémoire. Blocs de 1 à 4 Mio pour le réglage à 8 connexions, de 1 à 8 Mio
pour les autres.

| Réglage | Essai 1 | Essai 2 |
| --- | ---: | ---: |
| 8 connexions (réglage précédent) | 3,8 Mio/s | 5,3 Mio/s |
| 16 connexions | 15,2 / 17,0 Mio/s | 15,4 / 13,7 Mio/s |
| 24 connexions | 15,5 Mio/s | 16,4 Mio/s |
| 32 connexions | 18,8 Mio/s | 15,2 Mio/s |

16 connexions vont 3 à 4 fois plus vite que 8. Au-delà, les écarts restent dans le bruit de mesure.
**Réglage appliqué : 16 connexions, blocs de 1 à 8 Mio.** Jusqu'à environ 128 Mio peuvent être en
mémoire pendant un transfert MEGA. Le quota de transfert gratuit de MEGA reste une limite indépendante
de ce réglage.

Scripts (hors projet, non conservés) : mesure GoFile dans Electron, mesure MEGA avec megajs.

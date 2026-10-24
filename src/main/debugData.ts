import type { AppState, DiscoverItem, DownloadTask } from '@shared/types'
import type { DebugCell, DebugImage } from '@shared/debug'
import type { DebugDataset } from './debugSql'
import { DebugLog } from './debugLog'
import catalogue from '../../liens_extraits_clean.json'

export interface DebugInput { library: Omit<AppState, 'update'>; discover: DiscoverItem[]; downloads: DownloadTask[] }
export function debugDatasets(input: DebugInput, images: DebugImage[], log: DebugLog): DebugDataset[] {
  const { library, discover, downloads } = input
  const json = (value: unknown) => JSON.stringify(log.redact(value)) ?? null
  const table = (name: string, label: string, source: string, fields: string, rows: Record<string, unknown>[]): DebugDataset => {
    const columns = fields.split(' ').map(field => ({ name: field.replace(/:n$/, ''), type: (field.endsWith(':n') ? 'REAL' : 'TEXT') as 'REAL' | 'TEXT' }))
    return { name, label, source, columns, count: rows.length, rows: rows.map(original => {
      const safe = log.redact(original) as Record<string, unknown>
      return Object.fromEntries(columns.map(c => [c.name, safe[c.name] === undefined || safe[c.name] === null ? null : typeof safe[c.name] === 'number' ? safe[c.name] : typeof safe[c.name] === 'boolean' ? Number(safe[c.name]) : typeof safe[c.name] === 'string' ? safe[c.name] : json(safe[c.name])])) as Record<string, DebugCell>
    }) }
  }
  const network = log.snapshot()
  return [
    table('jeux', 'Jeux installés', 'bibliotheque.json / état courant', 'id titre dossier exe plateforme favori:n termine:n absent:n taille:n temps_joue:n ajoute_le:n json', library.games.map(g => ({ id: g.id, titre: g.customName || g.fiche?.title || g.folder.split(/[\\/]/).pop(), dossier: g.folder, exe: g.exe, plateforme: g.platform, favori: g.favorite, termine: g.finished, absent: g.missing, taille: g.sizeBytes, temps_joue: g.playtimeSec, ajoute_le: g.addedAt, json: json(g) }))),
    table('fiches', 'Fiches des jeux', 'bibliotheque.json / games.fiche', 'jeu_id titre source steam_id:n igdb_id:n jaquette banniere logo resume json', library.games.filter(g => g.fiche).map(g => ({ jeu_id: g.id, titre: g.fiche!.title, source: g.fiche!.source, steam_id: g.fiche!.steamAppId, igdb_id: g.fiche!.igdbId, jaquette: g.fiche!.cover, banniere: g.fiche!.hero, logo: g.fiche!.logo, resume: g.fiche!.summary, json: json(g.fiche) }))),
    table('collections', 'Collections', 'bibliotheque.json', 'id nom json', library.collections.map(c => ({ id: c.id, nom: c.name, json: json(c) }))),
    table('jeux_collections', 'Appartenances aux collections', 'bibliotheque.json', 'jeu_id collection_id', library.games.flatMap(g => (g.collectionIds || []).map(id => ({ jeu_id: g.id, collection_id: id })))),
    table('sessions', 'Sessions de jeu', 'bibliotheque.json', 'jeu_id titre debut:n fin:n duree:n', library.games.flatMap(g => g.sessions.map(s => ({ jeu_id: g.id, titre: g.customName || g.fiche?.title || g.id, debut: s.start, fin: s.end, duree: Math.max(0, s.end - s.start) / 1000 })))),
    table('candidats', 'Jeux à valider', 'bibliotheque.json', 'id dossier titre confiance:n json', library.candidates.map(c => ({ id: c.id, dossier: c.folder, titre: c.cleanedName, confiance: c.confidence, json: json(c) }))),
    table('telechargements', 'Téléchargements', 'telechargements.json / état courant', 'id source_id titre fichier chemin statut recus:n total:n debit:n import_statut jeu_id archive_supprimee:n virus_total erreur json', downloads.map(d => ({ id: d.id, source_id: d.sourceId, titre: d.title, fichier: d.name, chemin: d.path, statut: d.status, recus: d.received, total: d.total, debit: d.speed, import_statut: d.importStatus, jeu_id: d.gameId, archive_supprimee: d.archiveDeleted, virus_total: d.virusTotal?.status, erreur: d.error || d.archiveCleanupError, json: json(d) }))),
    table('catalogue', 'Catalogue des liens', 'liens_extraits_clean.json / copie intégrée', 'id titre fournisseur statut clictune hebergeur lien_direct fichiers:n erreur json', catalogue.map(c => ({ id: c.id, titre: c.titre, fournisseur: c.fournisseur, statut: c.statut, clictune: c.clictuneUrl, hebergeur: c.hosterUrl, lien_direct: c.directDownloadUrl, fichiers: c.fichiers.length, erreur: c.erreur, json: json(c) }))),
    table('fichiers_catalogue', 'Fichiers du catalogue', 'liens_extraits_clean.json / fichiers', 'source_id catalogue_id fichier_id titre nom taille:n lien_direct', catalogue.flatMap(c => c.fichiers.map((f, i) => ({ source_id: `${c.id}:${i}`, catalogue_id: c.id, fichier_id: f.id, titre: c.titre, nom: f.nom, taille: f.taille, lien_direct: ('directDownloadUrl' in f ? f.directDownloadUrl : null) || (c.fichiers.length === 1 ? c.directDownloadUrl : null) })))),
    table('decouvrir', 'Entrées de Découvrir', 'decouvrir.json / état courant', 'titre nom steam_id:n igdb_id:n jaquette bandeau resolu:n json', discover.map(d => ({ titre: d.title, nom: d.name, steam_id: d.appId, igdb_id: d.igdbId, jaquette: d.cover, bandeau: d.header, resolu: !!d.appId || !!d.notFound, json: json(d) }))),
    table('parametres', 'Paramètres', 'bibliotheque.json / secrets masqués', 'cle valeur', Object.entries(log.redact(library.settings) as Record<string, unknown>).map(([cle, value]) => ({ cle, valeur: typeof value === 'object' ? json(value) : value }))),
    table('images', 'Inventaire des images', 'cache local et références des fiches', 'id jeu_id titre role statut chemin url taille:n modifie_le:n', images.map(i => ({ id: i.id, jeu_id: i.gameId, titre: i.title, role: i.role, statut: i.status, chemin: i.path, url: i.url, taille: i.bytes, modifie_le: i.modifiedAt }))),
    table('reseau', 'Requêtes réseau', 'journal mémoire / démarrage actuel', 'id:n source methode url hote type statut:n duree:n taille:n en_cours:n erreur json', network.network.map(n => ({ id: n.id, source: n.source, methode: n.method, url: n.url, hote: n.host, type: n.type, statut: n.status, duree: n.durationMs, taille: n.bytes, en_cours: n.pending, erreur: n.error, json: json(n) }))),
    table('journal', 'Journal et appels IPC', 'journal mémoire / démarrage actuel', 'id:n date:n niveau source message duree:n detail', network.events.map(e => ({ id: e.id, date: e.at, niveau: e.level, source: e.source, message: e.message, duree: e.durationMs, detail: e.detail })))
  ]
}

import { describe, expect, it } from 'vitest'
import type { DownloadTask } from '@shared/types'
import { downloadPopupEvent, systemNotice } from './popups'

describe('Popups', () => {
  const task = (patch: Partial<DownloadTask>) => ({ title: 'Abzu', status: 'done', ...patch }) as DownloadTask

  it('annonce l’issue d’un téléchargement', () => {
    expect(downloadPopupEvent(task({ status: 'error', error: 'Quota' }))).toEqual({ kind: 'download-failed', title: 'Abzu', text: 'Quota' })
    expect(downloadPopupEvent(task({ importStatus: 'added', gameId: 'g' }))).toEqual({ kind: 'download-ready', gameId: 'g', title: 'Abzu' })
    expect(downloadPopupEvent(task({}))).toBeNull()
  })

})

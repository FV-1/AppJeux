// Liste de souhaits de Découvrir (alerte quand un jeu suivi passe en promo).

/** Ajoute ou retire un jeu de la liste de souhaits ; la promo en cours n'est pas annoncée (seules les suivantes). */
export function toggleWish(appId: number, wishlist: number[], seen: Record<string, number>, discount: number): Promise<void> {
  const on = wishlist.includes(appId)
  return window.api.updateSettings({
    wishlist: on ? wishlist.filter((x) => x !== appId) : [...wishlist, appId],
    wishlistSeen: on ? Object.fromEntries(Object.entries(seen).filter(([k]) => k !== String(appId))) : { ...seen, [appId]: discount }
  })
}

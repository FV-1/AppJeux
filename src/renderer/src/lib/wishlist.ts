// Liste personnelle des jeux de Decouvrir.
export function toggleWish(appId: number, wishlist: number[]): Promise<void> {
  return window.api.updateSettings({ wishlist: wishlist.includes(appId) ? wishlist.filter(id => id !== appId) : [...wishlist, appId] })
}

export type DeviceSystem = 'pc' | 'switch' | 'playstation'
const NAMES = { pc: 'PC', switch: 'Nintendo Switch', playstation: 'PlayStation' }

// Nintendo Switch : Simple Icons 12.4.0 ; PlayStation : Simple Icons 14.15.0 (CC0).
// https://github.com/simple-icons/simple-icons
const SWITCH = 'M14.176 24h3.674c3.376 0 6.15-2.774 6.15-6.15V6.15C24 2.775 21.226 0 17.85 0H14.1c-.074 0-.15.074-.15.15v23.7c-.001.076.075.15.226.15zm4.574-13.199c1.351 0 2.399 1.125 2.399 2.398 0 1.352-1.125 2.4-2.399 2.4-1.35 0-2.4-1.049-2.4-2.4-.075-1.349 1.05-2.398 2.4-2.398zM11.4 0H6.15C2.775 0 0 2.775 0 6.15v11.7C0 21.226 2.775 24 6.15 24h5.25c.074 0 .15-.074.15-.149V.15c.001-.076-.075-.15-.15-.15zM9.676 22.051H6.15c-2.326 0-4.201-1.875-4.201-4.201V6.15c0-2.326 1.875-4.201 4.201-4.201H9.6l.076 20.102zM3.75 7.199c0 1.275.975 2.25 2.25 2.25s2.25-.975 2.25-2.25c0-1.273-.975-2.25-2.25-2.25s-2.25.977-2.25 2.25z'
const PLAYSTATION = 'M8.984 2.596v17.547l3.915 1.261V6.688c0-.69.304-1.151.794-.991.636.18.76.814.76 1.505v5.875c2.441 1.193 4.362-.002 4.362-3.152 0-3.237-1.126-4.675-4.438-5.827-1.307-.448-3.728-1.186-5.39-1.502zm4.656 16.241l6.296-2.275c.715-.258.826-.625.246-.818-.586-.192-1.637-.139-2.357.123l-4.205 1.5V14.98l.24-.085s1.201-.42 2.913-.615c1.696-.18 3.785.03 5.437.661 1.848.601 2.04 1.472 1.576 2.072-.465.6-1.622 1.036-1.622 1.036l-8.544 3.107V18.86zM1.807 18.6c-1.9-.545-2.214-1.668-1.352-2.32.801-.586 2.16-1.052 2.16-1.052l5.615-2.013v2.313L4.205 17c-.705.271-.825.632-.239.826.586.195 1.637.15 2.343-.12L8.247 17v2.074c-.12.03-.256.044-.39.073-1.939.331-3.996.196-6.038-.479z'

/** Icône visuelle uniquement ; le type de jeu reste fourni par les données de la bibliothèque. */
export function DeviceIcon({ system, className = '', label }: { system: DeviceSystem; className?: string; label?: string }) {
  const name = label ?? NAMES[system]
  return <span className={`platform-icon device-icon device-${system} ${className}`} role="img" aria-label={name} title={name}>
    {system === 'pc' ? <svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="4" width="15" height="12" rx="1.5" /><path d="M9.5 16v4M6 20h7M20 4h2v16h-2M20 8h2" /></svg> : <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={system === 'switch' ? SWITCH : PLAYSTATION} /></svg>}
  </span>
}

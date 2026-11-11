export function IconeGoutte({ taille = 20, couleur = 'currentColor' }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M12 2.5C12 2.5 5 11.2 5 15.5C5 19.09 8.13 22 12 22C15.87 22 19 19.09 19 15.5C19 11.2 12 2.5 12 2.5Z"
        stroke={couleur} strokeWidth="1.8" strokeLinejoin="round"
      />
      <path d="M8.5 16.2C8.5 17.8 9.8 19 12 19" stroke={couleur} strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
    </svg>
  )
}

export function IconeAncre({ taille = 20, couleur = 'currentColor' }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="12" cy="5" r="2.1" stroke={couleur} strokeWidth="1.8" />
      <path d="M12 7.5V20" stroke={couleur} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6 10.5H18" stroke={couleur} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M4 14C4 17.5 7 20 12 20C17 20 20 17.5 20 14" stroke={couleur} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

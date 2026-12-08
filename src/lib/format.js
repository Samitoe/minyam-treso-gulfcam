import logoGulfcam from '../assets/logo-gulfcam.png'

export function formaterMontant(valeur) {
  const nombre = Number(valeur) || 0
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(nombre)
}

// Les polices intégrées de jsPDF ne savent pas afficher l'espace insécable
// fine (U+202F) qu'Intl.NumberFormat('fr-FR') utilise comme séparateur de
// milliers — il apparaît alors comme un caractère cassé (ex. "/"). Cette
// version remplace cet espace par un espace normal, uniquement pour les PDF.
export function formaterMontantPDF(valeur) {
  return formaterMontant(valeur).replace(/[\u202F\u00A0]/g, ' ')
}

// new Date().toISOString() convertit en UTC : pour un utilisateur dans un
// fuseau en avance sur UTC (ex. Cameroun, UTC+1), ça peut faire reculer la
// date d'un jour (minuit local = la veille en UTC). Cette fonction lit les
// composantes LOCALES de la date (celles qu'on a réellement posées), sans
// passer par une conversion UTC — à utiliser partout où une date locale doit
// devenir une chaîne AAAA-MM-JJ.
export function dateEnChaine(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// Une date invalide ou mal formée (donnée corrompue, format inattendu venant
// de la base) ne doit jamais faire planter toute la page : Intl.DateTimeFormat
// lève une RangeError sur une Date invalide, qui remonterait sans filet
// jusqu'à React et viderait tout l'écran. On protège donc chaque formatage.
export function formaterDate(dateStr) {
  if (!dateStr) return '—'
  try {
    const d = new Date(dateStr + 'T00:00:00')
    if (isNaN(d.getTime())) return String(dateStr)
    return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(d)
  } catch {
    return String(dateStr)
  }
}

export function formaterDateCourte(dateStr) {
  if (!dateStr) return '—'
  try {
    const d = new Date(dateStr + 'T00:00:00')
    if (isNaN(d.getTime())) return String(dateStr)
    return new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit' }).format(d)
  } catch {
    return String(dateStr)
  }
}

// Renvoie {debut, fin} (chaînes AAAA-MM-JJ) de la semaine ISO contenant `date` (lundi -> dimanche)
export function semaineDe(date = new Date()) {
  const d = new Date(date)
  const jour = (d.getDay() + 6) % 7 // 0 = lundi
  const lundi = new Date(d)
  lundi.setDate(d.getDate() - jour)
  const dimanche = new Date(lundi)
  dimanche.setDate(lundi.getDate() + 6)
  return { debut: dateEnChaine(lundi), fin: dateEnChaine(dimanche) }
}

export function aujourdHui() {
  return dateEnChaine(new Date())
}

export function debutDuMois(date = new Date()) {
  return dateEnChaine(new Date(date.getFullYear(), date.getMonth(), 1))
}

export function exporterCsv(nomFichier, entetes, lignes) {
  const echapper = (v) => {
    const s = String(v ?? '')
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const contenu = [entetes.map(echapper).join(';'), ...lignes.map((l) => l.map(echapper).join(';'))].join('\n')
  const blob = new Blob(['\uFEFF' + contenu], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nomFichier
  document.body.appendChild(lien)
  lien.click()
  document.body.removeChild(lien)
  URL.revokeObjectURL(url)
}

// Une ligne dont la 1ère colonne commence par "Total", "Sous-total", "Solde
// de fin/théorique/net" etc. est mise en évidence (vert, gras, blanc) dans
// le PDF et l'Excel — même traitement que la ligne de total des tableaux à
// l'écran.
const EST_LIGNE_TOTAL = /^(total|sous-total|solde de fin|solde théorique|solde net)/i

// Mêmes couleurs de marque que le PDF (RGB [21,108,58] / [13,80,49]), au
// format ARGB attendu par ExcelJS.
const EXCEL_VERT = 'FF156C3A'
const EXCEL_VERT_PROFOND = 'FF0D5031'
const EXCEL_GRIS = 'FF787878'
const EXCEL_FOND_ALTERNE = 'FFFAF9F5'
const EXCEL_BLANC = 'FFFFFFFF'

// feuilles = [{ nom: 'Feuille1', titre: 'Titre affiché en haut' (optionnel),
//               entetes: [...], lignes: [[...], ...] }, ...]
// Reproduit, dans le classeur Excel, la même mise en forme que l'export PDF
// (exporterPDF ci-dessous) : bandeau de titre + date en haut, en-tête vert
// marque avec texte blanc gras, lignes alternées, colonnes de montants
// alignées à droite avec séparateur de milliers, et lignes de total mises en
// évidence en vert — pour que l'extraction Excel s'affiche à l'identique de
// l'extraction PDF déjà en place.
export async function exporterExcel(nomFichier, feuilles) {
  const ExcelJS = (await import('exceljs')).default
  const classeur = new ExcelJS.Workbook()
  classeur.creator = 'Gulfcam Tréso App'
  classeur.created = new Date()

  // Supabase renvoie les colonnes "numeric" sous forme de texte (ex. "422500000"),
  // pas de vrai nombre JS — Excel les traiterait alors comme du texte : alignées
  // à gauche, sans séparateur de milliers. On détecte et convertit ici, une
  // fois pour toutes, pour que l'export Excel soit toujours propre quelle que
  // soit la page d'où il part.
  const estNombre = (v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v)))

  feuilles.forEach((f) => {
    const feuille = classeur.addWorksheet(f.nom.slice(0, 31), { views: [{ showGridLines: false }] })
    const nbColonnes = f.entetes.length
    const lignesConverties = f.lignes.map((ligne) => ligne.map((v) => (estNombre(v) ? Number(v) : v)))

    // Colonne numérique = toutes ses valeurs (non vides) sont de vrais nombres
    // — alignée à droite avec séparateur de milliers, comme dans le PDF.
    const colonneNumerique = f.entetes.map((_, col) => {
      const valeurs = lignesConverties.map((l) => l[col]).filter((v) => v !== '' && v !== null && v !== undefined)
      return valeurs.length > 0 && valeurs.every((v) => typeof v === 'number')
    })

    let ligneCourante = 1

    // Bandeau titre + date de génération, comme l'en-tête de chaque page PDF.
    if (f.titre) {
      feuille.mergeCells(ligneCourante, 1, ligneCourante, Math.max(nbColonnes, 1))
      const celluleTitre = feuille.getCell(ligneCourante, 1)
      celluleTitre.value = f.titre
      celluleTitre.font = { name: 'Calibri', size: 14, bold: true, color: { argb: EXCEL_VERT_PROFOND } }
      celluleTitre.alignment = { vertical: 'middle' }
      feuille.getRow(ligneCourante).height = 22
      ligneCourante++

      feuille.mergeCells(ligneCourante, 1, ligneCourante, Math.max(nbColonnes, 1))
      const celluleDate = feuille.getCell(ligneCourante, 1)
      celluleDate.value = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date())
      celluleDate.font = { name: 'Calibri', size: 10, italic: true, color: { argb: EXCEL_GRIS } }
      ligneCourante += 2 // + une ligne vide avant le tableau
    }

    const ligneEnTete = ligneCourante
    f.entetes.forEach((entete, col) => {
      const cellule = feuille.getCell(ligneEnTete, col + 1)
      cellule.value = entete
      cellule.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: EXCEL_BLANC } }
      cellule.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_VERT } }
      cellule.alignment = { horizontal: colonneNumerique[col] ? 'right' : 'left', vertical: 'middle' }
    })
    feuille.getRow(ligneEnTete).height = 20
    ligneCourante++

    lignesConverties.forEach((ligne, idxLigne) => {
      const estTotal = EST_LIGNE_TOTAL.test(String(ligne[0] ?? ''))
      const ligneExcel = ligneCourante
      ligne.forEach((v, col) => {
        const cellule = feuille.getCell(ligneExcel, col + 1)
        cellule.value = v === '' || v === null || v === undefined ? null : v
        cellule.alignment = { horizontal: colonneNumerique[col] ? 'right' : 'left', vertical: 'middle' }
        if (colonneNumerique[col] && typeof v === 'number') cellule.numFmt = '#,##0'
        if (estTotal) {
          cellule.font = { name: 'Calibri', size: 10, bold: true, color: { argb: EXCEL_BLANC } }
          cellule.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_VERT } }
        } else {
          cellule.font = { name: 'Calibri', size: 10 }
          // Lignes alternées (même rendu que alternateRowStyles côté PDF).
          if (idxLigne % 2 === 1) cellule.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_FOND_ALTERNE } }
        }
      })
      ligneCourante++
    })

    // Largeurs de colonnes — même heuristique que l'ancien export.
    f.entetes.forEach((entete, col) => {
      let largeurMax = String(entete ?? '').length
      lignesConverties.forEach((ligne) => {
        const v = ligne[col]
        if (v === '' || v === null || v === undefined) return
        const texte = typeof v === 'number' ? v.toLocaleString('fr-FR') : String(v)
        if (texte.length > largeurMax) largeurMax = texte.length
      })
      feuille.getColumn(col + 1).width = Math.min(Math.max(largeurMax + 2, 10), 45)
    })

    // En-tête figé à l'écran — pratique pour les tableaux longs (comme un
    // tableau qui tiendrait sur plusieurs pages PDF).
    feuille.views = [{ state: 'frozen', ySplit: ligneEnTete, showGridLines: false }]
  })

  const tampon = await classeur.xlsx.writeBuffer()
  const blob = new Blob([tampon], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nomFichier
  document.body.appendChild(lien)
  lien.click()
  document.body.removeChild(lien)
  URL.revokeObjectURL(url)
}

// titre : titre affiché en haut du PDF. sections = [{ titre: 'Section', entetes: [...], lignes: [[...], ...] }, ...]
// options.orientation : 'landscape' (défaut) ou 'portrait' — forcé pour tout le document.
// options.unePageParSection : true -> chaque section démarre sur une nouvelle page.
export async function exporterPDF(nomFichier, titre, sections, options = {}) {
  const { jsPDF } = await import('jspdf')
  await import('jspdf-autotable')
  const orientation = options.orientation || 'landscape'
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' })
  const margeCote = orientation === 'portrait' ? 12 : 10
  let y = 14
  doc.setFontSize(15)
  doc.setFont(undefined, 'bold')
  doc.text(titre, margeCote, y)
  y += 5
  doc.setFontSize(9)
  doc.setFont(undefined, 'normal')
  doc.setTextColor(120)
  doc.text(new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date()), margeCote, y)
  doc.setTextColor(0)
  y += 6

  // Les polices intégrées de jsPDF ne savent pas afficher certains espaces
  // Unicode (insécable fin, insécable normal) utilisés par le formatage des
  // nombres et des dates — filet de sécurité qui les neutralise partout,
  // même si un appelant a oublié de le faire en amont.
  const nettoyer = (v) => (typeof v === 'string' ? v.replace(/[\u202F\u00A0]/g, ' ') : v)

  sections.forEach((section, index) => {
    if (index > 0 && options.unePageParSection) {
      doc.addPage()
      y = 14
    }

    if (section.titre) {
      doc.setFontSize(10.5)
      doc.setFont(undefined, 'bold')
      doc.text(nettoyer(section.titre), margeCote, y)
      y += 1.5
    }
    if (section.sousTitre) {
      doc.setFontSize(8.5)
      doc.setFont(undefined, 'normal')
      doc.setTextColor(120)
      doc.text(nettoyer(section.sousTitre), margeCote, y + 3.5)
      doc.setTextColor(0)
      y += 4
    }

    // Colonne 0 (libellé) toujours alignée à gauche. Pour les autres, on
    // n'aligne à droite que les colonnes réellement numériques (montants) —
    // détectées en regardant si leurs valeurs ressemblent à des nombres
    // (chiffres, espaces de milliers, signe +/-/−). Un tableau avec
    // plusieurs colonnes de texte (compte, catégorie, activité, libellé...)
    // les aurait sinon toutes collées à droite, illisibles et à cheval sur
    // la colonne suivante.
    const ressembleAUnNombre = (v) => {
      const texte = String(v ?? '').trim()
      return texte !== '' && /^[+\-−]?[\d\s]+([.,]\d+)?$/.test(texte)
    }
    // Pour les colonnes numériques, on réserve explicitement la largeur du
    // plus long montant (+ en-tête) plutôt que de laisser l'auto-sizing
    // décider : trop juste, il forçait "28 842 000" à revenir à la ligne
    // alors qu'un nombre, lui, doit toujours tenir sur une seule ligne.
    doc.setFontSize(7)
    doc.setFont(undefined, 'bold')
    const largeurTexte = (v) => doc.getTextWidth(String(v ?? ''))

    const infosColonnes = section.entetes.map((entete, i) => {
      const valeurs = section.lignes.map((ligne) => ligne[i]).filter((v) => v !== '' && v !== null && v !== undefined)
      return { i, estNumerique: valeurs.length > 0 && valeurs.every(ressembleAUnNombre), valeurs }
    })

    // Parmi les colonnes de texte, celle dont le contenu est en moyenne le
    // plus long (typiquement "Libellé"/"Détail") est la colonne "libre" :
    // elle absorbe tout l'espace restant du tableau. Les autres colonnes de
    // texte, plus courtes (compte, catégorie, activité, statut...), ont au
    // contraire une largeur calculée sur leur contenu, pour ne pas revenir
    // à la ligne inutilement ni empiéter sur la colonne libre.
    const colonnesTexte = infosColonnes.filter((c) => !c.estNumerique)
    let colonneLibre = -1
    let meilleureLongueurMoyenne = -1
    colonnesTexte.forEach((c) => {
      const longueurMoyenne = c.valeurs.length > 0 ? c.valeurs.reduce((s, v) => s + String(v ?? '').length, 0) / c.valeurs.length : 0
      if (longueurMoyenne > meilleureLongueurMoyenne) { meilleureLongueurMoyenne = longueurMoyenne; colonneLibre = c.i }
    })

    const columnStyles = {}
    infosColonnes.forEach(({ i, estNumerique, valeurs }) => {
      if (estNumerique) {
        const pluslarge = Math.max(largeurTexte(section.entetes[i]), ...valeurs.map((v) => largeurTexte(nettoyer(v))))
        columnStyles[i] = { halign: 'right', overflow: 'visible', cellWidth: pluslarge + 7 }
      } else if (i === colonneLibre) {
        columnStyles[i] = { halign: 'left' }
      } else {
        const pluslarge = Math.max(largeurTexte(section.entetes[i]), ...valeurs.map((v) => largeurTexte(nettoyer(v))))
        columnStyles[i] = { halign: 'left', cellWidth: Math.min(pluslarge + 6, 45) }
      }
    })
    doc.setFont(undefined, 'normal')

    doc.autoTable({
      startY: y,
      head: [section.entetes.map(nettoyer)],
      body: section.lignes.map((ligne) => ligne.map(nettoyer)),
      // "overflow: visible" (par défaut, ci-dessous) laissait un texte trop
      // long pour sa colonne déborder tel quel par-dessus la colonne
      // suivante au lieu de revenir à la ligne — d'où des colonnes qui
      // semblaient collées. "linebreak" fait revenir le texte à la ligne
      // dans sa cellule (la ligne du tableau s'agrandit en hauteur si
      // besoin), ce qui garde chaque colonne dans ses limites — sauf les
      // colonnes numériques ci-dessus, dont la largeur réservée est
      // toujours assez grande pour ne jamais avoir besoin de revenir à la
      // ligne. cellPadding augmenté pour une
      // respiration visuelle entre colonnes voisines (ex. Sens / Montant).
      styles: { fontSize: 7, cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 }, overflow: 'linebreak', valign: 'middle' },
      columnStyles,
      headStyles: { fillColor: [21, 108, 58], textColor: 255, fontStyle: 'bold', fontSize: 7 },
      alternateRowStyles: { fillColor: [250, 249, 245] },
      margin: { left: margeCote, right: margeCote },
      tableWidth: 'auto',
      willDrawCell: (data) => {
        const premiereColonne = String(data.row.raw?.[0] ?? '')
        if (data.section === 'body' && EST_LIGNE_TOTAL.test(premiereColonne)) {
          data.cell.styles.fillColor = [21, 108, 58]
          data.cell.styles.textColor = 255
          data.cell.styles.fontStyle = 'bold'
        }
      }
    })
    y = doc.lastAutoTable.finalY + 6
  })

  doc.save(nomFichier)
}

// Export PDF d'un seul tableau — utilisé par les boutons d'export individuels
// de chaque section du Tableau de bord. L'orientation est choisie
// automatiquement pour que le tableau reste bien cadré sur la page : peu de
// colonnes -> portrait (plus compact), beaucoup de colonnes -> paysage.
export async function exporterPdfTable(nomFichier, titre, sousTitre, entetes, lignes, options = {}) {
  const orientation = options.orientation || (entetes.length > 5 ? 'landscape' : 'portrait')
  return exporterPDF(nomFichier, titre, [{ sousTitre, entetes, lignes }], { orientation })
}

// Résolution de capture : plus c'est haut, plus le texte reste net une fois
// l'image réinsérée (et souvent réduite) dans la page PDF.
const ECHELLE_CAPTURE = 4

// Capture un ou plusieurs éléments DOM tels qu'ils s'affichent réellement à
// l'écran (mêmes polices, couleurs, fonds, bordures...) et les empile dans un
// seul canevas — utilisé pour que le PDF soit visuellement identique à
// l'application, au pixel près, plutôt qu'une reconstruction approximative.
// Les éléments portant la classe "no-print" (boutons d'export, filtres...)
// sont masqués pendant la capture, comme à l'impression. On attend que les
// polices (Fraunces / Inter / IBM Plex Mono) soient réellement chargées avant
// de capturer : sinon html2canvas peut saisir un rendu encore en polices de
// repli, ce qui ressort flou/décalé une fois agrandi dans le PDF.
async function capturerElementsEnCanevas(elements) {
  const { default: html2canvas } = await import('html2canvas')
  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.ready } catch { /* tant pis, on capture quand même */ }
  }
  const canevas = []
  for (const el of elements) {
    if (!el) continue
    // eslint-disable-next-line no-await-in-loop
    canevas.push(await html2canvas(el, {
      scale: ECHELLE_CAPTURE,
      backgroundColor: '#ffffff',
      useCORS: true,
      imageTimeout: 0,
      // html2canvas mesure le texte mot par mot par défaut ; avec certaines
      // polices, ça peut mal estimer la largeur des espaces et coller les
      // mots ensemble. Le rendu lettre par lettre est plus lent mais fidèle.
      letterRendering: true,
      onclone: (clonedDoc) => {
        // Cause racine du flou/texte collé constatés jusqu'ici : la page
        // applique "zoom: 0.88" sur <body> (réduction globale de l'appli).
        // Cette propriété CSS non standard perturbe la mesure du texte par
        // html2canvas (espaces mal calculés -> mots collés, rendu plus
        // flou). On neutralise ce zoom uniquement sur le clone utilisé pour
        // la capture (jamais sur la page réelle), ce qui restaure une
        // mesure de texte fiable ; le canevas obtenu est simplement un peu
        // plus grand, ce qui ne pose aucun problème car il est ensuite
        // redimensionné proportionnellement pour tenir sur la page PDF.
        clonedDoc.documentElement.style.zoom = '1'
        clonedDoc.body.style.zoom = '1'
        clonedDoc.querySelectorAll('.no-print').forEach((n) => { n.style.display = 'none' })
        clonedDoc.querySelectorAll('tr.ligne-repliee').forEach((n) => { n.style.display = 'table-row' })
        // Deuxième cause, plus sournoise, du rendu "pas net" : les cartes
        // (".carte", dont les 7 pastilles chiffrées en haut du tableau de
        // bord) apparaissent avec une animation d'entrée en fondu
        // (opacity 0 -> 1 sur 0.3s). Si la capture a lieu pendant que cette
        // animation est encore en cours (ce qui arrive selon le moment où le
        // bouton "Exporter" est cliqué), html2canvas fige une image à mi-fondu :
        // les couleurs (rouge/vert) ressortent alors délavées/pâles, avec un
        // texte à faible contraste — ce qui donne une impression de flou
        // même si les pixels sont nets. On coupe ici, une fois pour toutes,
        // toute animation et transition CSS dans le clone utilisé pour la
        // capture, afin de toujours figer l'état final (pleine opacité,
        // position normale), quel que soit le moment exact de la capture.
        const styleAntiAnimation = clonedDoc.createElement('style')
        styleAntiAnimation.textContent = `
          *, *::before, *::after {
            animation-play-state: paused !important;
            animation-delay: -9999s !important;
            transition: none !important;
          }
        `
        clonedDoc.head.appendChild(styleAntiAnimation)
      }
    }))
  }
  if (canevas.length === 0) return null
  const largeur = Math.max(...canevas.map((c) => c.width))
  const ecart = 36
  const hauteur = canevas.reduce((s, c) => s + c.height, 0) + ecart * (canevas.length - 1)
  const combine = document.createElement('canvas')
  combine.width = largeur
  combine.height = hauteur
  const ctx = combine.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, largeur, hauteur)
  let decalage = 0
  canevas.forEach((c) => {
    ctx.drawImage(c, 0, decalage)
    decalage += c.height + ecart
  })
  return combine
}

// Charge le logo GULFCAM (bundle Vite) en élément <img> prêt à être inséré
// dans le PDF. Mis en cache le temps de la session pour ne le charger qu'une
// fois, même si plusieurs PDF sont générés à la suite.
let logoImagePromise = null
async function chargerLogo() {
  if (!logoImagePromise) {
    logoImagePromise = new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = logoGulfcam
    })
  }
  return logoImagePromise
}

// Export PDF fidèle à l'écran — chaque "page" capture un ou plusieurs
// éléments DOM (mêmes caractères, couleurs, fonds que l'application) sous
// une entête soignée (liseré tricolore, logo, titre, date bien visible) et
// un pied de page (date de génération, numéro de page).
//
// Une section trop haute pour tenir sur une seule page (ex. la Situation de
// trésorerie avec beaucoup de comptes) n'est PAS comprimée jusqu'à devenir
// illisible : elle est découpée en autant de tranches que nécessaire,
// chacune affichée à une taille normale sur sa propre page ("(suite)"),
// plutôt que rapetissée pour tenir entièrement d'un bloc.
// pages = [{ titre, elements: [nodeDOM, ...] }, ...]
export async function exporterCapturePDF(nomFichier, pages) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const margeCote = 10
  const largeurPage = doc.internal.pageSize.getWidth()
  const hauteurPage = doc.internal.pageSize.getHeight()
  const largeurUtile = largeurPage - margeCote * 2
  const dateGeneration = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date())
  const logo = await chargerLogo()

  // Même hauteur d'entête (donc même hauteur disponible pour l'image)
  // utilisée pour toutes les pages, qu'elles portent un titre ou non, pour
  // pouvoir découper une capture en tranches de hauteur identique.
  const hauteurEntete = 13.5
  const hauteurPied = 7
  const hauteurDispo = hauteurPage - (margeCote + 2 + hauteurEntete) - margeCote - hauteurPied

  // ---- Phase 1 : capturer chaque section, et découper celles qui
  // dépassent la hauteur d'une page en plusieurs tranches ----
  const tranches = []
  for (const page of pages) {
    // eslint-disable-next-line no-await-in-loop
    const combine = await capturerElementsEnCanevas(page.elements)
    if (!combine) continue
    const largeurImg = largeurUtile
    const echellePxParMm = combine.width / largeurImg // identique en x et y (aspect préservé)
    const hauteurDispoPx = hauteurDispo * echellePxParMm
    const nbTranches = Math.max(1, Math.ceil(combine.height / hauteurDispoPx))
    for (let t = 0; t < nbTranches; t++) {
      const sy = t * hauteurDispoPx
      const sHeight = Math.min(hauteurDispoPx, combine.height - sy)
      tranches.push({
        // Seules les tranches après la première portent "(suite)" — la
        // première garde le titre normal de la section.
        titre: t > 0 && page.titre ? `${page.titre} (suite ${t + 1}/${nbTranches})` : page.titre,
        canvas: combine,
        pleine: nbTranches === 1,
        sy,
        sHeight,
        largeurImg,
        hauteurImg: sHeight / echellePxParMm
      })
    }
  }

  // ---- Phase 2 : dessiner chaque tranche sur sa propre page ----
  tranches.forEach((tr, i) => {
    if (i > 0) doc.addPage()

    // ---- Liseré tricolore de marque, en tête de chaque page ----
    doc.setFillColor(217, 18, 58)   // var(--marque-rouge)
    doc.rect(0, 0, largeurPage / 3, 1.6, 'F')
    doc.setFillColor(242, 183, 5)   // var(--marque-jaune)
    doc.rect(largeurPage / 3, 0, largeurPage / 3, 1.6, 'F')
    doc.setFillColor(21, 108, 58)   // var(--marque-vert)
    doc.rect((largeurPage / 3) * 2, 0, largeurPage / 3, 1.6, 'F')

    let y = margeCote + 2
    const xTexte = logo ? margeCote + 13 : margeCote

    if (logo) {
      const hLogo = 11
      const wLogo = hLogo * (logo.width / logo.height)
      doc.addImage(logo, 'PNG', margeCote, y - 2, wLogo, hLogo, 'logo-gulfcam-pdf', 'SLOW')
    }

    if (tr.titre) {
      doc.setFont(undefined, 'bold')
      doc.setFontSize(14.5)
      doc.setTextColor(13, 80, 49) // var(--marque-vert-profond)
      doc.text(tr.titre, xTexte, y + 3)
      doc.setFont(undefined, 'normal')
      doc.setFontSize(10)
      doc.setTextColor(90, 96, 92)
      doc.text(dateGeneration, xTexte, y + 8.5)
      doc.setTextColor(0)
    } else {
      doc.setFont(undefined, 'bold')
      doc.setFontSize(11)
      doc.setTextColor(13, 80, 49)
      doc.text('Gulfcam Tréso App — GULFCAM SAS', xTexte, y + 3)
      doc.setFont(undefined, 'normal')
      doc.setFontSize(8.5)
      doc.setTextColor(120)
      doc.text(dateGeneration, xTexte, y + 7.5)
      doc.setTextColor(0)
    }
    y += hauteurEntete

    // Tableaux calés en haut de page (juste sous l'entête, marge
    // raisonnable) plutôt que centrés verticalement — évite le grand vide
    // au-dessus d'un tableau court et garde une lecture plus naturelle.
    const xImg = margeCote + (largeurUtile - tr.largeurImg) / 2
    const yImg = y + 3
    const source = tr.pleine ? tr.canvas : extraireTranche(tr.canvas, tr.sy, tr.sHeight)
    doc.addImage(source.toDataURL('image/png', 1), 'PNG', xImg, yImg, tr.largeurImg, tr.hauteurImg, undefined, 'SLOW')

    // ---- Pied de page ----
    const yPied = hauteurPage - margeCote + 1
    doc.setDrawColor(228, 225, 216)
    doc.setLineWidth(0.2)
    doc.line(margeCote, yPied - 4, largeurPage - margeCote, yPied - 4)
    doc.setFont(undefined, 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(140)
    doc.text('Gulfcam Tréso App', margeCote, yPied)
    doc.text(`Page ${i + 1} / ${tranches.length}`, largeurPage - margeCote, yPied, { align: 'right' })
    doc.setTextColor(0)
  })

  doc.save(nomFichier)
}

// Découpe verticalement un canevas (une tranche de hauteur sHeight à
// partir de l'ordonnée sy) dans un nouveau canevas — utilisé pour répartir
// une capture trop haute pour une page sur plusieurs pages du PDF, chacune
// à taille normale, plutôt que de la comprimer en un seul bloc illisible.
function extraireTranche(canevasSource, sy, sHeight) {
  const tranche = document.createElement('canvas')
  tranche.width = canevasSource.width
  tranche.height = sHeight
  tranche.getContext('2d').drawImage(canevasSource, 0, sy, canevasSource.width, sHeight, 0, 0, canevasSource.width, sHeight)
  return tranche
}

// Variante pour un seul tableau (boutons d'export individuels) — une seule
// page, un seul élément capturé.
export async function exporterElementPDF(nomFichier, titre, element) {
  return exporterCapturePDF(nomFichier, [{ titre, elements: [element] }])
}

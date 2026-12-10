# EXIF GPS → localisation automatique du post

Date : 2026-12-10

## Intent

Quand on ajoute des photos qui portent une géolocalisation dans leurs métadonnées
EXIF, pré-remplir automatiquement la localisation du post au lieu de devoir la
poser à la main (GPS navigateur ou recherche Nominatim).

## Approches considérées

1. **Frontend seul (choisie)** : `exifr` dans le navigateur lit le GPS du `File`
   au moment de la sélection ; le formulaire pré-remplit `coordinates`. Zéro
   changement backend, instantané, marche pour tous les formats image y compris
   HEIC.
2. Backend à l'upload (parse EXIF côté serveur, coordonnées dans la réponse de
   `/upload-media`) : un seul endroit de parsing, mais déploiement backend +
   API à étendre, pre-fill seulement après l'upload. Écartée.

## Règles

- Seules les **images** sont parsées (pas les vidéos — exifr ne lit pas le GPS
  mp4).
- **Première photo avec GPS qui gagne**, dans l'ordre de sélection.
- **Jamais d'écrasement** : si des coordonnées sont déjà posées (manuellement,
  ou GPS navigateur, ou déjà présentes sur le post édité), on n'y touche pas.
- S'applique aux **deux** points d'ajout de médias : CreatePostFormContent
  (création, partagé mobile/desktop) et EditPostDialog (édition, seulement si
  le post n'a pas déjà de localisation).
- La localisation pré-remplie reste modifiable/supprimable comme toute
  localisation (carte + bouton ✕ existants) — aucun nouveau contrôle UI.
- Un toast discret confirme la détection ; aucun message si aucune photo n'a de
  GPS (comportement inchangé).

## Non-goals

- Aucun changement backend ni DB : les coordonnées transitent par le payload
  post existant.
- Pas de stripping EXIF des originaux servis par `/uploads` (fait existant
  connu, à traiter séparément si demandé).
- Pas de re-géocodage au moment du form : le chip lieu reste le reverse
  geocoding à la volée existant (`usePlaceName`).

## How

- Dépendance : `exifr` (package.json racine, frontend).
- Nouveau util `src/utils/exifGps.ts` : `extractPhotoGps(file)` →
  `{lat, lng} | null` (silencieux sur erreur/format sans GPS).
- Branchement dans `handleMediaFileChange` des deux composants, en parallèle de
  l'upload, garde fonctionnelle `setCoordinates(prev => prev ?? gps)`.
- Clé i18n `common.locationDetectedFromPhoto` (en/fr/es/de).

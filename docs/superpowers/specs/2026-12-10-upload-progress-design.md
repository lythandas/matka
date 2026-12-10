# Barre de progression d'upload — design (validé)

## Intent
Voir la progression réelle de l'envoi des médias (photos/vidéos) au lieu d'un
texte « Envoi en cours… » figé, en mobile comme desktop. Contexte : uploads
depuis le téléphone en connexion lente.

## Décisions
- **Barre réelle** : `XMLHttpRequest` + `xhr.upload.onprogress` (octets envoyés),
  remplace le `fetch` dans les 3 surfaces d'upload (CreatePostFormContent,
  EditPostDialog desktop+mobile, ManageAccountDialog image de profil).
  Aucun changement backend (le corps reste le JSON base64 actuel).
- **Progression agrégée** sur les envois multi-fichiers (séquentiels) :
  barre unique sur le total d'octets, libellé « photo 2/5 ».
- **Pas de vitesse ni de temps restant** (directive utilisateur).
- **À 100 % du corps**, le serveur transcode encore (sharp/HEIC) : la barre
  reste pleine avec un état « traitement… » jusqu'à la réponse.
- Vidéos couvertes par la même barre.

## Non-goals
- Barre par fichier, vitesse, ETA, annulation d'upload.
- Changement du format d'upload (multipart, direct S3…).

## Approches écartées
- Barre animée indéterminée : ne dit rien sur une vraie connexion lente.
- `fetch` + streams : pas d'événement de progression d'upload fiable cross-browser.
- Multipart/chunked : imposerait des changements backend pour ce gain.

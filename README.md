# FamilyGames TV — page affichée par la télé

Page web affichée par la télé pendant Mimes et Pictionnary : carte en grand, chrono, scores.
Le téléphone envoie l'état du jeu (`TvState`, voir `app/src/main/java/com/example/familygames/cast/TvProtocol.kt`) ;
cette page ne fait que l'afficher. Elle sert dans deux modes :
- **Google Cast** : hébergée sur GitHub Pages, messages reçus sur le canal `urn:x-cast:com.example.familygames` ;
- **Mode télé** (Android TV sans Cast utilisable, ex. Freebox Player POP) : embarquée dans l'APK et ouverte par
  `TvActivity`, qui appelle `window.familyGamesRender(state)`.

## Mode télé : installation sur une Android TV (une seule fois)
1. Télé : Paramètres > Préférences de l'appareil > À propos > appuyer 7 fois sur « Build »,
   puis Options pour les développeurs > activer « Débogage USB ».
2. PC : `adb connect <ip-de-la-télé>:5555` (accepter l'autorisation sur la télé), puis `adb install -r app-debug.apk`.
3. Télé : ouvrir FamilyGames dans les applications. Téléphone (même Wi-Fi) : Mimes / Pictionnary → icône TV.

## Tester dans un navigateur
Ouvrir `index.html?demo` dans Chrome : touches 1 à 9 (ou clic) pour parcourir les écrans, P pour pause.
`index.html?demo=N` ouvre directement l'écran N.

## Mise en service (une seule fois)
1. **Héberger** ce dossier en HTTPS (GitHub Pages d'un dépôt public, Firebase Hosting…).
   Le Chromecast doit pouvoir charger `https://…/index.html`.
2. **Google Cast SDK Developer Console** — https://cast.google.com/publish (inscription 5 $, une fois) :
   - *Add new application* → **Custom Receiver** → nom « FamilyGames », URL = adresse de `index.html` ;
   - noter l'**Application ID** (8 caractères).
3. **Tant que l'application n'est pas publiée** : *Add new device* avec le **numéro de série** du Chromecast
   (Google Home → appareil → Paramètres → Informations sur l'appareil), puis redémarrer le Chromecast
   (prise en compte en ~15 min).
4. Dans l'app Android, remplacer `cast_app_id` dans `app/src/main/res/values/strings.xml` par l'Application ID,
   puis réinstaller l'app.

## Utilisation
Lancer Mimes ou Pictionnary → icône Cast dans la barre du haut (visible si un Chromecast est sur le même Wi-Fi)
→ choisir la télé. L'équipe qui devine tourne le dos à l'écran ; le téléphone reste la télécommande.

## Déboguer
Avec le Chromecast enregistré (étape 3) : Chrome → `chrome://inspect` → *Devices* → inspecter la page du receiver.

## Écrans
`idle`, `ready`, `playing`, `timeUp`, `results`, `scoreboard`, `podium` (Mimes / Pictionnary et partie) et
`question` (Contrario : lecteur + intitulé de la carte seulement, jamais les indices ni la solution).

## Faire évoluer le format
Tout champ ajouté à `TvState` doit être géré dans `receiver.js` (`render`). Les valeurs par défaut sont toujours
envoyées (`encodeDefaults = true`).

## Sons
Les bips des 5 dernières secondes et l'alarme de fin de chrono sont joués par la télé (Web Audio, sans fichier).
Pendant la diffusion, le téléphone ne joue plus ces sons et se contente de vibrer (`GameFeedback.soundOnTv`).

## Emojis
Les anciens Chromecast (ex. 2ᵉ génération) n'ont pas de police emoji : chaque emoji affiché est remplacé par une
image de `emoji/` (fonction `emojify`, table `EMOJI` dans `receiver.js`). **Nouvel emoji (nouveau jeu…)** : ajouter
le SVG `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/<code>.svg` dans `emoji/` et l'entrée dans `EMOJI`.

Images : [Twemoji](https://github.com/jdecked/twemoji) © Twitter, Inc. et contributeurs, licence
[CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/).

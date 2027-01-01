# Format d'un programme

## Champs facultatifs de l’éditeur

Garde les identifiants existants quand tu renommes ou déplaces une séance. Chaque copie reçoit un identifiant neuf.

- `customDays: true` conserve les jours choisis manuellement sur un programme généré.
- Sur un exercice, `separate: true` isole la progression de cette séance, y compris si d’autres séances partagent le même exercice via `linked`.
- `since` est le lundi de début des performances comparables (AAAA-MM-JJ). Après modification du format, `formatChanged: true` permet d’afficher la dernière charge connue.
- `resumeSid` et `resumeUntil` désignent la séance source et la dernière semaine de référence choisies à la reprise. Ces champs ne contiennent aucune performance.

La sauvegarde complète contient aussi les séances réalisées, leur contexte et les éventuelles modifications planifiées. Le fichier du programme seul ne suffit pas pour restaurer ces données.

Les exercices personnels portent un identifiant unique préfixé par `perso-`. Leurs paramètres, muscle principal et associations articulaires font partie de la séance. Ils restent proposés dans le catalogue tant qu’ils figurent dans le programme ou dans une séance archivée.

Un identifiant terminé par `_aide` désigne une machine assistée (tractions, dips) : les kilos notés sont l’aide, donc moins de kilos veut dire plus difficile. `inc` devient alors la baisse d’aide. Jamais avec `unit: "s"`. L’identifiant ne change pas ensuite, sinon l’historique se lit à l’envers.

Un programme créé manuellement (`manual: true`) comprend 6, 12, 18 ou 24 semaines au départ. Le brouillon local `manualDraft` est inclus dans la sauvegarde complète. Seul ce brouillon peut contenir des séances vides. L’activation et l’import d’un programme nécessitent au moins un exercice dans chaque séance.

## Mésocycles personnalisés (V94)

Avec `customCycles: true`, la durée totale couvre 1 à 104 semaines. Chaque bloc de travail peut être suivi d’une semaine `deload`. Sur le bloc de travail, `bigR` et `isoR` définissent les répétitions polyarticulaires et d’isolation pour les exercices à plage variable. Les plages fixes restent inchangées.

`rirBig` et `rirIso` donnent les cibles par défaut. `weekly` contient éventuellement une paire de chaînes par semaine de travail, par exemple `[["3","2"],["2","1-2"]]` pour deux semaines. Les cibles personnalisées remplacent `rirWeeks`. Les protections de fatigue et les adaptations validées restent prioritaires.

`cut` réduit les séries de 1 à 99 % (50 par défaut, nombre restant arrondi au supérieur). `lightRir` remplace `rirLight` pour la récupération planifiée ou anticipée. Aucune charge n’est imposée. `sourceWeeks` conserve les bornes initiales des blocs déplacés pour les prescriptions spécifiques.

## Importer un programme

Un programme est un fichier JSON. Le plus simple : dans l'appli, onglet **Profil › Programme › Télécharger (modèle)**. Modifie ce fichier, puis importe-le avec **Importer**. Si le fichier contient une erreur, l'appli la signale et garde l'ancien programme.

## Structure générale

```json
{
  "format": "suivi-muscu-programme",
  "version": 1,
  "name": "Mon programme",
  "start": "2027-01-04",
  "weeks": 12,
  "daily": { "n": "Gainage", "detail": "3 x 30 s · chaque jour" },
  "keyLifts": ["squat", "dc"],
  "rirWeeks": { "1": "3" },
  "mesos": [ ... ],
  "sessions": [ ... ]
}
```

| Champ | Obligatoire | Rôle |
|---|---|---|
| `format` | oui | Toujours `"suivi-muscu-programme"` |
| `name` | oui | Nom affiché dans l'appli |
| `start` | oui | Date de début (AAAA-MM-JJ), de préférence un lundi : les semaines vont du lundi au dimanche. Le profil peut la remplacer. Garde la même date si tu retouches un programme en cours |
| `weeks` | oui | Nombre de semaines (1 à 104) |
| `daily` | non | Tâche quotidienne cochable sur l'Accueil (supprime le champ si inutile) |
| `keyLifts` | non | Identifiants des exercices suivis dans « Objectifs de charge » |
| `linked` | non | Exercices à progression commune : l'objectif part de la dernière séance de l'exercice, quelle que soit la séance (semaine en cours comprise). Chacun doit être dans au moins 2 séances avec les mêmes `s`, `r`, `ranges`, `extra`, `bonus` et `unit`. Réglable dans l'appli (Profil › Modifier le programme) |
| `rirLight` | non | RIR affiché les semaines allégées (texte, par défaut `"3-4"`) |
| `advice` | non | Conseils écrits, affichés sur l'Accueil les jours de séance : `[{ "t": "Mobilité de cheville avant la séance", "s": ["jambes"] }]`. `t` : 200 caractères au plus ; `s` : identifiants des séances concernées, facultatif (toutes sinon). 20 conseils au plus |
| `rirWeeks` | non | RIR imposé aux polyarticulaires certaines semaines (ex. `"1": "3"` en semaine 1, même écriture que `rirBig`) |

## Mésocycles (`mesos`)

Ils doivent couvrir toutes les semaines, de 1 à `weeks`, sans trou ni chevauchement.

```json
{ "id": "M1", "name": "M1 Fondation", "from": 1, "to": 5, "phase": "Prise de muscle",
  "kcal": "+200 kcal", "bigR": [8, 12], "rirBig": "2", "rirIso": "1" },
{ "id": "A1", "name": "Semaine allégée", "from": 6, "to": 6, "deload": true, "phase": "Récupération" }
```

| Champ | Rôle |
|---|---|
| `from`, `to` | Première et dernière semaine |
| `deload` | `true` réduit les séries de base de moitié, arrondies au supérieur. Le RIR suit `rirLight` ou 3–4 par défaut. |
| `adapt` | Choix facultatif du bilan, réservé à un bloc de travail. Un seul choix par bloc. |
| `bigR` | Fourchette de reps des gros mouvements (exercices `"big": true`) |
| `rirBig` / `rirIso` | RIR des polyarticulaires / de l'isolation (texte : `"2"` ou `"1-2"`). Visé à la dernière série de l'exercice et comparé au RIR noté sur cette série pour décider de la progression : tout autre texte s'affiche, mais le RIR est alors ignoré |
| `phase`, `kcal` | Textes affichés sur l'Accueil (facultatifs) |

### Ajustements enregistrés dans le bilan

1. `{"kind":"ease"}` réduit le volume la première semaine et impose au moins 2 RIR hors allègement.
2. `{"kind":"volume","id":"dc"}` ajoute une série à cet exercice pendant les semaines de travail avec moins de deux signaux. Toujours lu, mais l'appli ne le propose plus depuis le 20/12/2026 : une série de plus se propose au haut de la fourchette, sur la page de l'exercice.
3. `{"kind":"force"}` alterne les semaines de 4–6 répétitions et de `bigR` sur les mouvements principaux hors `noFail`. Les semaines lourdes gardent au moins 2 RIR.

Le regroupement de deux semaines allégées est une modification du calendrier. Après confirmation, le bloc suivant commence une semaine plus tôt et conserve sa date de fin.

## Séances (`sessions`)

```json
{ "id": "lundi", "dow": 1, "name": "Lundi — Haut du corps", "focus": "Pecs et dos",
  "ex": [
    { "id": "dc", "n": "Développé couché", "s": 3, "r": [8, 12], "rest": 150, "big": true,
      "tempo": "2/0/1/0", "note": "Omoplates serrées", "muscles": { "pecs": 1, "triceps": 0.5 } },
    { "id": "ecarte", "n": "Écarté poulie", "s": 2, "r": [12, 15], "rest": 90, "iso": true,
      "muscles": { "pecs": 1 }, "ranges": [{ "from": 7, "r": [15, 20] }] }
  ] }
```

| Champ | Rôle |
|---|---|
| `id` | Identifiant unique : lettres sans accent, chiffres, tirets (40 caractères maximum) (sert à relier tes séances d'une semaine à l'autre : ne le change plus une fois utilisé) |
| `dow` | Facultatif. Jour de la semaine : 0 dimanche, 1 lundi … 6 samedi (sert à ouvrir la bonne séance le jour J). Sans `dow` : l'appli ouvre la première séance non faite de la semaine, et les conseils suivent cette séance |
| `n` | Nom de l'exercice |
| `s` | Nombre de séries (1 à 10) |
| `r` | Fourchette de reps `[min, max]` (1 à 100), ou de secondes avec `unit` (1 à 600) |
| `pair` | Facultatif. `true` = superset avec l'exercice suivant : les deux sur la même page, séries alternées (A1, B1, A2…), sans repos entre les deux, repos de l'exercice suivant après lui. Jamais sur le dernier exercice ni sur deux exercices de suite (2 exercices par superset) |
| `warm` | Facultatif. Échauffement perso, remplace le calcul automatique : liste de 0 à 6 séries `{ "reps": 1 à 30, "pct": 0.1 à 0.95 (part de la charge de travail), "rest": 0 à 600 s }`. `[]` = aucune série d'échauffement ; champ absent = calcul automatique. Interdit avec `unit`. Réglable dans l'appli (Profil › Modifier le programme) |
| `pairRest` | Facultatif, seulement avec `pair`. Repos après le superset, en secondes (10 à 600) ; sinon repos de l'exercice suivant, qui garde sa valeur si le superset est séparé. Réglable dans l'appli (Profil › Modifier le programme) |
| `unit` | Facultatif. `"s"` = exercice en durée (gainage) : secondes au lieu de reps, chronomètre sur chaque série, sans charge, RIR, échauffement ni courbe de charge. L'objectif suit la même règle que les reps (+1 s au total par séance, jusqu'au haut de la fourchette) |
| `rest` | Repos en secondes |
| `big` | Gros mouvement : sa fourchette suit `bigR` du mésocycle |
| `iso` | Isolation : RIR `rirIso` (sinon `rirBig`) |
| `cat` | `"postural"` : protocole postural, sans série d'échauffement (W), et son objectif se compare à la séance juste avant au lieu de la même séance la semaine d'avant. Champ facultatif. Sinon : 3 séries W si `big`, 1 si `iso` (0 si le muscle a déjà travaillé dans la séance), 2 pour les autres |
| `noFail` | Jamais à l'échec (RIR 2-3) |
| `bonus` | Nombre de séries retirées si le bilan fatigue compte 2 signaux |
| `inc` | Hausse de charge en kg quand le haut de la fourchette est atteint (par défaut 1 en isolation, 2.5 sinon). Modifiable dans « Modifier le programme », de 0,25 à 20 kg |
| `ranges` | Change la fourchette à partir d'une semaine donnée |
| `tempo`, `note` | Affichés sur la page séance (20 et 1000 caractères au plus) |
| `extra` | Séries en plus sur une période, hors semaines allégées : `{ "from": 19, "to": 23, "s": 1 }` (1 à 5 séries) |
| `muscles` | Muscles travaillés : 1 = principal, 0.5 = secondaire |
| `joints` | Articulations sollicitées (facultatif) : `epaules`, `coudes`, `poignets`, `lombaires`, `hanches`, `genoux`, `chevilles` |
| `patterns` | Mouvements (facultatif) : `poussee`, `tirage`, `quads`, `ischios`. Sans `joints` ni `patterns`, le mode protection ne s'applique jamais à l'exercice |

Longueurs maximales à l'import : nom du programme, d'une séance ou d'un exercice 80 caractères, `focus` 120.

Muscles possibles : `pecs`, `epaules_avant`, `epaules_lat`, `epaules_post`, `dos`, `trapezes`, `lombaires`, `biceps`, `triceps`, `avantbras`, `abdos`, `quadriceps`, `ischios`, `adducteurs`, `fessiers`, `mollets`.

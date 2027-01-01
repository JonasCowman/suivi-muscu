# Suivi muscu

Application web installable (PWA) pour suivre un programme de musculation, créé dans l'application selon la morphologie, les antécédents et le matériel, ou importé : séances avec chrono de repos, progression, bilan de fatigue, mensurations et carte musculaire.

Chaque utilisateur crée son profil (prénom, sexe, taille, date de début) au premier lancement. Les données restent sur son téléphone (localStorage) : penser à exporter régulièrement depuis l'onglet Profil. L'Accueil le rappelle après 7 jours sans export.

Un programme personnalisé s'importe depuis Profil › Programme. Format décrit dans [FORMAT-PROGRAMME.md](FORMAT-PROGRAMME.md).

Les mots soulignés en pointillé (RIR, 1RM, mésocycle, PDC, Arrêt) ouvrent leur explication. Progrès › Exercices donne accès aux fiches d'exercice et aux records. Progrès › Calendrier permet de noter une séance oubliée. Progrès › Suivi accepte un poids cible facultatif. Nutrition affiche un jour ou la moyenne de la semaine.

- Tests de la logique : `node logic.test.js`

### RIR et étalonnage

En séance, touche la case RIR après avoir saisi la charge et les répétitions. Le choix valide la série et déclenche le repos habituel. Tu peux aussi valider sans RIR avec la coche, puis le renseigner plus tard. Après la dernière série d’un exercice, l’application demande le RIR s’il manque ; « Fermer » le laisse pour plus tard. « Je ne sais pas » reste distinct d’une interruption. La saisie regroupe les réserves élevées en 4+, sauf si la cible ou une ancienne valeur demande de distinguer 5+.

Le RIR visé porte sur la dernière série : les premières séries gardent normalement plus de réserve. Seul le RIR de la dernière série décide de la progression. À la cible ou au-dessus, la charge peut monter ; une répétition sous la cible ajoute seulement une répétition à l’objectif ; deux ou plus maintiennent l’objectif. Sans RIR à la dernière série (vide ou « Je ne sais pas »), la charge ne monte pas : une alerte demande de le noter.

Sur certains exercices d’isolation à la machine ou à la poulie, « Étalonner la dernière série » apparaît une fois les séries précédentes validées. Le test reste facultatif. Il est désactivé notamment en semaine allégée, en cas de protection, de fatigue signalée à partir de deux signaux ou de consigne sans échec.

L’historique conserve le total des répétitions et le RIR final de 0. Le rappel indique l’estimation et la réserve observée au point d’arrêt. Pour les objectifs et le tableau de comparaison, seules les répétitions au point d’arrêt et la réserve observée à cet instant (plafonnée à 5) sont utilisées. Les autres RIR ne sont pas corrigés automatiquement.

### Suivi des genoux (facultatif)

Profil › Suivi des genoux. Désactivé par défaut. Note la douleur de chaque genou, de 0 à 10, avant la séance, au plus fort de chaque exercice suivi et le lendemain au même geste. Le seuil de douleur est à choisir, sans valeur proposée.

Sur les exercices suivis, une douleur au-dessus du seuil, une série arrêtée pour douleur, une aggravation le lendemain ou une note manquante retiennent la hausse de charge. Une hausse possible est annoncée, jamais préremplie. Les autres exercices ne changent pas.

Des phases, changées à la main, peuvent mettre un exercice de côté, réduire ses séries, changer sa fourchette, relever le RIR visé ou le passer en isométrie. Le programme enregistré n’est jamais modifié : désactiver le suivi suffit pour le retrouver. Aucun dosage n’est fourni pour ces phases : à fixer avec un professionnel de santé. L’application ne pose aucun diagnostic.

Un programme guidé, facultatif, s’adresse à une tendinopathie rotulienne déjà diagnostiquée. Il remplace les exercices de quadriceps des séances jambes par ceux d’un niveau : isométrie, renforcement lent, force, puis réceptions et sauts. Exercices, séries et seuil sont choisis par l’utilisateur, rien n’est coché d’avance. Les repères affichés citent leur source. À valider avec un professionnel de santé.

- Chaque étape, chaque niveau et chaque hausse d’un réglage se confirme. Un signal de douleur, une note manquante, la fatigue ou un délai trop court retient la suite. Changer quand même reste possible, noté comme un choix manuel.
- Après une pause ou 14 jours sans séance, les délais repartent de zéro et les charges sont à retrouver. Les sauts attendent la confirmation de la reprise.
- Le programme enregistré reste intact. S’il change de séances jambes ou d’exercices de quadriceps, ceux-ci sont mis de côté jusqu’à la confirmation des réglages.
- Les décisions restent visibles dans Progrès › Genoux, même après l’arrêt.
- Un guide de tempo plein écran, sans rien à toucher pendant la série, compte les phases du mouvement ou les secondes d’une tenue. Il n’enregistre rien.

### Crédits

- Tracés anatomiques : [react-muscle-highlighter](https://github.com/soroojshehryar/react-muscle-highlighter) (MIT), voir `body-data.js`
- Polices : Barlow et Barlow Condensed (SIL Open Font License)
- Aliments : [table Ciqual 2025](https://doi.org/10.5281/zenodo.17550133) de l'Anses (CC-BY 4.0), adaptée (valeurs arrondies, traces comptées 0, aliments sans kcal ou macros retirés, sucres, fibres, gras saturés et sel parfois inconnus), voir `ciqual.js`

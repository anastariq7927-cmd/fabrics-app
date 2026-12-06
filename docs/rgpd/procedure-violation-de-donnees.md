# Procédure — Violation de données personnelles

Articles 33 et 34 du RGPD. Une violation est toute perte, fuite, modification ou accès non autorisé à des données personnelles : compte admin piraté, sauvegarde perdue, fichier envoyé au mauvais destinataire, serveur compromis, ordinateur volé avec un export JSON, etc.

## Qui décide

- **Responsable de la procédure :** [À COMPLÉTER : référent RGPD]
- **Suppléant :** [À COMPLÉTER : président·e de l'association]
- **Référent technique :** [À COMPLÉTER]

Toute personne de l'équipe qui constate ou suspecte une violation prévient **immédiatement** le responsable, même en cas de doute.

## Délais

| Étape | Délai |
|---|---|
| Notification à la CNIL (si risque pour les personnes) | **72 h** après en avoir eu connaissance, même incomplète : on complète ensuite |
| Information des personnes concernées (si risque élevé) | Dans les meilleurs délais |
| Inscription au registre interne | Toujours, même sans notification |

## Étapes

### 1. Contenir (heure 0)

- Compte admin compromis : supprimer la ligne dans `public.admins`, réinitialiser le mot de passe et le facteur MFA (voir [SECURITE-EXPLOITATION.md](../SECURITE-EXPLOITATION.md)).
- Clés compromises (`SERVICE_ROLE_KEY`, `JWT_SECRET`, `INTERNAL_TOKEN`, SMTP) : rotation immédiate (même document).
- Serveur compromis : couper l'accès public (`bash scripts/deploy.sh down`), conserver les journaux, ne pas effacer les traces.

### 2. Évaluer (avant H+24)

- Quelles données ? (identité, e-mail, fichiers de conception, notes…)
- Combien de personnes ?
- Quelle conséquence possible ? (hameçonnage ciblé, divulgation de propriété intellectuelle d'une entreprise, etc.)
- Le journal `admin_access_log` indique ce qui a été consulté ou exporté et par quel compte.

**Risque ?** Notifier la CNIL, sauf si la violation est très peu susceptible d'engendrer un risque (ex. : données chiffrées dont la clé n'a pas fuité).
**Risque élevé ?** Informer aussi les personnes concernées.

### 3. Notifier la CNIL

Téléservice : https://notifications.cnil.fr/notifications/index — avec la nature de la violation, les catégories et le nombre approximatif de personnes et de données, les conséquences probables, les mesures prises.

### 4. Informer les personnes (si risque élevé)

E-mail clair : ce qui s'est passé, les données concernées, ce que nous avons fait, ce qu'elles peuvent faire (se méfier des e-mails frauduleux, changer un mot de passe…), le contact du référent.

### 5. Corriger et documenter

Corriger la cause, puis remplir le registre ci-dessous.

## Registre des violations

| Date de découverte | Description | Données et personnes concernées | Conséquences | Mesures prises | Notifiée à la CNIL (date) | Personnes informées (date) |
|---|---|---|---|---|---|---|
| | | | | | | |

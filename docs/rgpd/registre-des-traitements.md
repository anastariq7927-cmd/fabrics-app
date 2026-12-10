# Registre des activités de traitement — FabriCS

Registre tenu au titre de l'article 30 du RGPD. Il décrit les traitements de données personnelles réalisés par l'association à travers le site FabriCS. À mettre à jour à chaque nouveau traitement ou changement (nouveau formulaire, nouveau prestataire, nouvelle durée de conservation).

**Dernière mise à jour :** 06/12/2026 — **Tenu par :** [À COMPLÉTER] (référent RGPD)

## Responsable de traitement

| | |
|---|---|
| Organisme | FabriCS, [À COMPLÉTER : forme juridique et n° d'inscription] |
| Adresse | [À COMPLÉTER] |
| Représentant légal | [À COMPLÉTER : président·e] |
| Référent RGPD | [À COMPLÉTER : nom, e-mail] |
| Contact pour l'exercice des droits | [À COMPLÉTER : e-mail affiché dans la politique de confidentialité] |
| DPO | Aucun (non obligatoire pour l'association) |

---

## Traitement n° 1 — Formulaire de contact « Rejoindre »

| Rubrique | Contenu |
|---|---|
| Finalité | Répondre aux personnes qui contactent l'association (adhésion, partenariat, événement, question) |
| Base légale | Intérêt légitime de l'association à répondre aux demandes qui lui sont adressées (art. 6.1.f) |
| Personnes concernées | Étudiants, personnels, entreprises, particuliers qui écrivent via le site |
| Données | Nom, adresse e-mail, intention (catégorie), message libre, langue, date |
| Données sensibles | Aucune collectée volontairement ; le formulaire invite à ne pas en saisir |
| Destinataires | Membres du bureau ayant un compte admin ; boîte e-mail de l'équipe (`MAIL_TO`) |
| Sous-traitants | Hébergeur du serveur ; fournisseur d'envoi d'e-mails (voir `sous-traitants.md`) |
| Transferts hors UE | Aucun |
| Durée de conservation | 3 ans après réception, puis suppression automatique (fonction `purge_expired_personal_data`) |
| Mesures de sécurité | Voir la section « Mesures de sécurité communes » |

## Traitement n° 2 — Demandes de fabrication (impression 3D, laser, CAO, électronique, conseil)

| Rubrique | Contenu |
|---|---|
| Finalité | Étudier la demande, établir un devis, réaliser et remettre la pièce, informer le demandeur par e-mail de l'avancement |
| Base légale | Mesures précontractuelles et exécution du contrat (art. 6.1.b) |
| Personnes concernées | Demandeurs : étudiants (cotisants ou non), personnels internes, entreprises et collectivités, particuliers |
| Données | Nom, e-mail, téléphone (facultatif), structure (facultative), profil, cadre du projet, nom d'association, besoin décrit, notes libres, fichier de conception, préférences techniques, échéance, devis, historique des échanges, date d'information sur la confidentialité (`consent_at`) |
| Données sensibles | Aucune collectée volontairement |
| Destinataires | Membres de l'équipe fabrication ayant un compte admin ; le demandeur lui-même via son lien de suivi |
| Sous-traitants | Hébergeur du serveur ; fournisseur d'envoi d'e-mails |
| Responsable distinct | HelloAsso, pour le paiement en ligne : l'association lui transmet nom, e-mail, référence et montant pour pré-remplir le paiement, et ne reçoit en retour que la confirmation (numéro de commande, montant, date), jamais de donnée bancaire |
| Transferts hors UE | Aucun |
| Durée de conservation | Fichier de conception : 6 mois après la clôture. Lien de suivi : désactivé 6 mois après la clôture. Identité du demandeur : 3 ans après la clôture, puis anonymisation (les données techniques et montants restent à des fins statistiques). Demande sans activité pendant 1 an : considérée comme close |
| Mesures de sécurité | Voir la section « Mesures de sécurité communes » ; fichiers dans un espace de stockage privé, partagés par liens signés de 10 min, téléchargés et jamais affichés dans le navigateur |

## Traitement n° 3 — Comptes de l'équipe (espace admin)

| Rubrique | Contenu |
|---|---|
| Finalité | Authentifier les membres de l'équipe qui gèrent le site et les demandes |
| Base légale | Intérêt légitime (sécurité du site et des données) |
| Personnes concernées | Membres du bureau et de l'équipe fabrication |
| Données | E-mail, empreinte du mot de passe, facteur d'authentification TOTP, journaux de connexion |
| Destinataires | Administrateur technique du serveur |
| Durée de conservation | Durée du mandat ; compte supprimé au départ de la personne (revue à chaque changement de bureau) |

## Traitement n° 4 — Journal des accès aux données personnelles

| Rubrique | Contenu |
|---|---|
| Finalité | Tracer qui consulte, exporte ou supprime des données personnelles (sécurité, art. 32 ; preuve du traitement des demandes de droits) |
| Base légale | Obligation de sécurité (art. 32) et intérêt légitime |
| Données | E-mail de l'admin, action, identifiant de la demande ou e-mail concerné, date |
| Destinataires | Admins |
| Durée de conservation | 1 an, puis suppression automatique |

## Traitement n° 5 — Journaux techniques et protection contre les abus

| Rubrique | Contenu |
|---|---|
| Finalité | Sécurité du site : limitation du nombre d'envois par adresse IP, diagnostic des erreurs |
| Base légale | Intérêt légitime (sécurité) |
| Données | Adresse IP, date, URL appelée, message d'erreur |
| Durée de conservation | Compteurs anti-abus : 1 h maximum, en mémoire. Journaux des conteneurs : rotation à 3 × 10 Mo par service (quelques jours) |

## Traitement n° 6 — Sauvegardes

| Rubrique | Contenu |
|---|---|
| Finalité | Restaurer le service en cas d'incident |
| Base légale | Obligation de sécurité (art. 32) |
| Données | Copie intégrale de la base et des fichiers déposés |
| Sous-traitants | Fournisseur du stockage de sauvegarde (UE) |
| Durée de conservation | 14 jours (rotation automatique) |
| Mesures de sécurité | Chiffrement restic (AES-256) avant envoi ; clé conservée hors du serveur |

---

## Mesures de sécurité communes

- Connexions HTTPS uniquement (HSTS) ; en-têtes de sécurité (CSP, anti-clickjacking).
- Accès aux données réservé aux comptes admin, avec **double authentification obligatoire** (TOTP) ; contrôle d'accès appliqué par la base elle-même (Row Level Security).
- Journal des consultations, exports et suppressions (traitement n° 4).
- Base de données accessible uniquement depuis le serveur ; aucune inscription publique.
- Formulaires publics protégés par limitation de débit, vérification anti-robot sans cookie, piège à robots et plafond quotidien.
- Purge automatique quotidienne des données dont la durée de conservation est dépassée.
- Sauvegardes chiffrées hors du serveur, test de restauration trimestriel.
- Dépendances logicielles surveillées (`npm audit`).

Procédures associées : [droits des personnes](procedure-droits-des-personnes.md), [violation de données](procedure-violation-de-donnees.md), [sous-traitants](sous-traitants.md), [exploitation sécurisée](../SECURITE-EXPLOITATION.md).

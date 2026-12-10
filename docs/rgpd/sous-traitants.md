# Sous-traitants et destinataires externes — FabriCS

Article 28 du RGPD : chaque prestataire qui traite des données personnelles pour le compte de l'association doit être lié par un contrat (ou des conditions générales) contenant les clauses de l'article 28 (DPA). Conserver une copie de chaque contrat avec ce document.

| Prestataire | Rôle | Données concernées | Localisation | Contrat / DPA | Vérifié le |
|---|---|---|---|---|---|
| [À COMPLÉTER : hébergeur du serveur] | Hébergement du serveur (site, base, fichiers) | Toutes | [À COMPLÉTER : pays, doit être dans l'UE] | [À COMPLÉTER : lien ou fichier] | |
| [À COMPLÉTER : fournisseur SMTP] | Envoi des e-mails (accusés de réception, devis, notifications à l'équipe) | Nom, e-mail, contenu des e-mails | [À COMPLÉTER] | [À COMPLÉTER] | |
| [À COMPLÉTER : stockage des sauvegardes, ex. Scaleway, OVH] | Stockage des sauvegardes chiffrées | Toutes (chiffrées avant envoi, le prestataire n'a pas la clé) | [À COMPLÉTER : UE] | [À COMPLÉTER] | |
| Supabase Inc. (projet cloud `ircemdwccpjfrpyikwds`) | **Uniquement si ce projet reçoit encore des données réelles** (environnement de développement) | Selon l'usage | Vérifier la région du projet (doit être UE) | Accepter le DPA dans le tableau de bord Supabase, ou supprimer le projet | |

## Destinataires qui ne sont pas des sous-traitants

| Organisme | Rôle | Remarque |
|---|---|---|
| HelloAsso | Paiement en ligne des devis (API Checkout) et cotisations | Responsable de traitement distinct : la personne paie directement sur HelloAsso. Le site lui transmet nom, e-mail, référence de la demande et montant pour pré-remplir le paiement ; il ne reçoit en retour que la confirmation (commande, montant, date), aucune donnée bancaire |
| CentraleSupélec | — | Aucune donnée transmise par le site. Si l'école fournit un jour des listes (membres, cotisants), formaliser l'échange par une convention |

## Services volontairement non utilisés

- Aucun outil de mesure d'audience ni de publicité.
- Polices de caractères, scripts et captcha servis depuis notre propre serveur (aucune requête vers Google ou un autre tiers lors d'une visite).

## À faire à chaque nouveau prestataire

1. Vérifier la localisation des données (UE, ou pays bénéficiant d'une décision d'adéquation).
2. Récupérer et archiver le DPA.
3. Ajouter une ligne ici et mettre à jour la politique de confidentialité (`frontend/src/legal/content.js`) et le [registre](registre-des-traitements.md).

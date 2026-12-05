# Référence de l'API PsyMate

Généré depuis le contrat OpenAPI (`PsyMate API`, info.version 0.19.0). 133 chemins, 245 schémas.

Toutes les routes `/api/**` exigent une session (cookie posé par `POST /api/auth/login`), sauf celles marquées publiques dans leur description (`/api/auth/*`, `/api/public/**`, `/api/me/appeal`, `/api/me/export`). Erreurs : `application/problem+json` avec `code` et `errors[]`.

## Sommaire

- [Administration : journal](#tag-administration-journal) (1)
- [Administration : praticiens](#tag-administration-praticiens) (4)
- [Administration : vocabulaire de l'annuaire](#tag-administration-vocabulaire-de-lannuaire) (3)
- [Administration : vérifications](#tag-administration-verifications) (6)
- [Agenda](#tag-agenda) (4)
- [Annuaire public](#tag-annuaire-public) (3)
- [Authentification](#tag-authentification) (13)
- [Chronologie](#tag-chronologie) (2)
- [Contact public](#tag-contact-public) (1)
- [Double authentification](#tag-double-authentification) (4)
- [Entrées](#tag-entrees) (6)
- [Export de compte](#tag-export-de-compte) (3)
- [Export patient](#tag-export-patient) (1)
- [Facturation : chiffres](#tag-facturation-chiffres) (2)
- [Facturation : factures](#tag-facturation-factures) (12)
- [Facturation : paiements](#tag-facturation-paiements) (5)
- [Facturation : prestations](#tag-facturation-prestations) (4)
- [Facturation : profil du patient](#tag-facturation-profil-du-patient) (2)
- [Facturation : réglages](#tag-facturation-reglages) (4)
- [Facturation : séances à facturer](#tag-facturation-seances-a-facturer) (5)
- [Graphe](#tag-graphe) (2)
- [Liens](#tag-liens) (4)
- [Patients](#tag-patients) (10)
- [Prise de rendez-vous en ligne](#tag-prise-de-rendez-vous-en-ligne) (6)
- [Profil 360](#tag-profil-360) (4)
- [Profil annuaire](#tag-profil-annuaire) (6)
- [Préférences](#tag-preferences) (2)
- [Recherche](#tag-recherche) (1)
- [Recours](#tag-recours) (3)
- [Rendez-vous](#tag-rendez-vous) (7)
- [Séances](#tag-seances) (4)
- [Sécurité du compte](#tag-securite-du-compte) (2)
- [Tags](#tag-tags) (4)
- [Vocabulaire](#tag-vocabulaire) (3)
- [Vocabulaire de l'annuaire](#tag-vocabulaire-de-lannuaire) (1)
- [Vue d'ensemble](#tag-vue-densemble) (1)
- [Vérification du praticien](#tag-verification-du-praticien) (8)
- [Émotions personnelles](#tag-emotions-personnelles) (4)

## <a id="tag-administration-journal"></a>Administration : journal

### `GET /api/admin/journal`

**Liste le journal d'administration, du plus récent au plus ancien**

Administrateur avec 2FA. Lecture seule : décisions d'administration (kind admin.<kind>) et événements de sécurité, du plus récent au plus ancien, avec filtres cumulables kind, practitionerId, actorId, from, to. Jamais d'adresse IP, et les lignes d'audit patient (kind patient.*) sont écartées. Deux paginations au choix : par curseur opaque (cursor ; nextCursor null sur la dernière page) ou par numéro de page (page, à partir de 1) ; limit 50 par défaut, bornée à 1..200 sans erreur. total donne le nombre de lignes pour les filtres, toutes pages confondues. Aucune route d'écriture sur le journal (405).

operationId : `listAdminJournal`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `kind` | query | string | non | Type d'événement : égalité exacte ou préfixe (kind=admin retient admin et tous les admin.*). Minuscules, chiffres, points et soulignés, 64 caractères au plus, commençant par une lettre ; sinon 422 INVALID_KIND. Absent : tous les types. |
| `practitionerId` | query | string | non | Identifiant du compte concerné (UUID) ; sinon 422 INVALID_ID. Absent : tous. |
| `actorId` | query | string | non | Identifiant de l'administrateur auteur (UUID) ; sinon 422 INVALID_ID. Absent : tous. |
| `from` | query | string | non | Début de période, inclus : date-heure ISO 8601 avec fuseau, ou jour AAAA-MM-JJ (début de journée UTC). Sinon 422 INVALID_DATE. |
| `to` | query | string | non | Fin de période, incluse : date-heure ISO 8601 avec fuseau, ou jour AAAA-MM-JJ (fin de journée UTC incluse). Sinon 422 INVALID_DATE. |
| `cursor` | query | string | non | Curseur opaque (nextCursor de la page précédente, à renvoyer tel quel) ; absent pour la première page. Illisible : 422 INVALID_CURSOR. |
| `page` | query | integer (int32) | non | Numéro de la page à lire, 1 pour la première (pagination par numéro, avec total) ; ne se combine pas avec cursor (422 PAGE_WITH_CURSOR). Inférieur à 1 : 422 INVALID_PAGE. Au-delà de la dernière page : items vide. |
| `limit` | query | integer (int32) | non | Nombre maximal de lignes par page : 50 par défaut, ramené dans l'intervalle 1 à 200 sans erreur. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [JournalDto](#schema-journaldto) (*/*) | Page du journal. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_KIND (kind), INVALID_ID (practitionerId ou actorId, UUID illisible), INVALID_DATE (from ou to), INVALID_CURSOR (cursor illisible), INVALID_PAGE (page inférieur à 1), PAGE_WITH_CURSOR (page et cursor ensemble). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-administration-praticiens"></a>Administration : praticiens

### `GET /api/admin/practitioners`

**Liste les comptes avec recherche, filtres et compteurs par statut**

Administrateur avec 2FA. Liste les comptes (praticiens et administrateurs) du plus récemment créé au plus ancien. Filtres cumulables : q (recherche dans le nom d'affichage et l'e-mail), status, role, profession. counts donne le nombre de comptes par statut (approved, under_review, needs_more, suspended, rejected) pour q, role et profession, sans le filtre status ni la pagination : il sert aux onglets. Deux paginations au choix : par curseur opaque (cursor ; nextCursor null sur la dernière page) ou par numéro de page (page, à partir de 1) ; limit 50 par défaut, bornée à 1..200 sans erreur. total donne le nombre de comptes pour tous les filtres, status compris, toutes pages confondues.

operationId : `listAdminPractitioners`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `q` | query | string | non | Texte recherché, sans casse, dans le nom d'affichage ou l'e-mail (correspondance sur une partie du texte) ; 100 caractères au plus après suppression des blancs de bord (422 TOO_LONG). Vide ou absent : pas de filtre. |
| `status` | query | `email_pending` \| `docs_pending` \| `under_review` \| `approved` \| `needs_more` \| `rejected` \| `suspended` \| `closed` | non | Statut de vérification : email_pending, docs_pending, under_review, approved, needs_more, rejected, suspended ou closed. Absent : tous les statuts. Autre valeur : 422 INVALID_STATUS. |
| `role` | query | `practitioner` \| `admin` | non | Rôle du compte : practitioner ou admin. Absent : tous les rôles. Autre valeur : 422 INVALID_ROLE. |
| `profession` | query | `psychologist` \| `psychiatrist` \| `coach` | non | Profession : psychologist, psychiatrist ou coach. Absent : toutes. Autre valeur : 422 INVALID_PROFESSION. |
| `cursor` | query | string | non | Curseur opaque (nextCursor de la page précédente, à renvoyer tel quel) ; absent pour la première page. Illisible : 422 INVALID_CURSOR. |
| `page` | query | integer (int32) | non | Numéro de la page à lire, 1 pour la première (pagination par numéro, avec total) ; ne se combine pas avec cursor (422 PAGE_WITH_CURSOR). Inférieur à 1 : 422 INVALID_PAGE. Au-delà de la dernière page : items vide. |
| `limit` | query | integer (int32) | non | Nombre maximal de comptes par page : 50 par défaut, ramené dans l'intervalle 1 à 200 sans erreur. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AccountListDto](#schema-accountlistdto) (*/*) | Page de comptes et compteurs par statut. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : TOO_LONG (q, plus de 100 caractères), INVALID_STATUS (status), INVALID_ROLE (role), INVALID_PROFESSION (profession), INVALID_CURSOR (cursor illisible), INVALID_PAGE (page inférieur à 1), PAGE_WITH_CURSOR (page et cursor ensemble). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/admin/practitioners/{id}`

**Affiche le compte d'un praticien avec ses décisions et ses recours**

Administrateur avec 2FA. Renvoie l'état du compte, l'historique des décisions d'administration (du plus récent au plus ancien) et les recours déposés. Un compte administrateur peut aussi être consulté. Aucune donnée patient.

operationId : `getAdminPractitioner`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du compte. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AccountDetailDto](#schema-accountdetaildto) (*/*) | Détail du compte. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_PRACTITIONER_NOT_FOUND : aucun compte avec cet identifiant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/admin/practitioners/{id}/reactivate`

**Réactive un compte suspendu ou refusé avec un motif obligatoire**

Administrateur avec 2FA. Le motif (20 à 4000 caractères) est contrôlé en premier. Seuls les comptes suspended ou rejected sont réactivables. Le compte retrouve le statut qu'il avait avant sa suspension (à défaut approved s'il a déjà été approuvé, sinon docs_pending) ; un dossier refusé revient à docs_pending (il doit être redéposé). La date de suspension et la purge planifiée sont effacées. Décision reactivated et ligne admin.reactivate au journal ; e-mail au praticien envoyé de façon asynchrone après l'enregistrement.

operationId : `reactivateAdminPractitioner`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du compte à réactiver. |

Corps (`application/json`) : [ReasonRequest](#schema-reasonrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [ReactivateDto](#schema-reactivatedto) (*/*) | Compte réactivé, avec son nouveau statut. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps absent ou JSON illisible (code propre à ce module). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_PRACTITIONER_NOT_FOUND : aucun compte avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_ACCOUNT_NOT_REACTIVABLE : le compte n'est ni suspended ni rejected. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : REQUIRED, TOO_SHORT (moins de 20 caractères), TOO_LONG (plus de 4000 caractères) sur le champ reason. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/admin/practitioners/{id}/suspend`

**Suspend un compte avec un motif obligatoire**

Administrateur avec 2FA. Le motif (20 à 4000 caractères) est contrôlé en premier. Impossible sur un compte déjà suspended, rejected ou closed, sur soi-même, ni sur le dernier administrateur actif. Effets : statut suspended, toutes les sessions révoquées, décision suspended et ligne admin.suspend au journal (le statut précédent y est conservé pour la réactivation), fiche d'annuaire publique dépubliée par événement, e-mail au praticien envoyé de façon asynchrone après l'enregistrement. Le praticien peut alors déposer un recours.

operationId : `suspendAdminPractitioner`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du compte à suspendre. |

Corps (`application/json`) : [ReasonRequest](#schema-reasonrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [SuspendDto](#schema-suspenddto) (*/*) | Compte suspendu. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps absent ou JSON illisible (code propre à ce module). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_PRACTITIONER_NOT_FOUND : aucun compte avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_SELF_SUSPEND : l'administrateur vise son propre compte ; ADMIN_ACCOUNT_NOT_SUSPENDABLE : le compte est déjà suspended, rejected ou closed ; ADMIN_LAST_ADMIN : la cible est le dernier administrateur actif. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : REQUIRED, TOO_SHORT (moins de 20 caractères), TOO_LONG (plus de 4000 caractères) sur le champ reason. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-administration-vocabulaire-de-lannuaire"></a>Administration : vocabulaire de l'annuaire

### `GET /api/admin/vocabulary/directory`

**Liste les spécialités et publics de l'annuaire, actifs ou non**

Admin avec double authentification active. Rend toutes les entrées, actives ou non, des deux types (par type puis rang puis libellé français) ou d'un seul avec kind ; usedByPublishedProfiles compte les fiches publiées qui utilisent le code. Liste complète, non paginée.

operationId : `listAdminDirectoryVocabulary`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `kind` | query | `specialty` \| `audience` | non | Type à lister : specialty (spécialités) ou audience (publics). Absent ou vide : les deux types. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [ListDto](#schema-listdto) (*/*) | Entrées du vocabulaire (items). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_VALUE (kind autre que specialty ou audience). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/admin/vocabulary/directory`

**Ajoute une spécialité ou un public à l'annuaire**

Admin avec double authentification active. Crée une entrée active ; le code ne change plus ensuite et ne se supprime jamais. Sans sortOrder, l'entrée prend le rang suivant celui du dernier de son type (32767 au plus). Réponse 201 avec l'entrée créée.

operationId : `createAdminDirectoryVocabulary`

Corps (`application/json`) : [CreateRequest](#schema-createrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [ItemDto](#schema-itemdto) (*/*) | Entrée créée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_BODY : corps JSON illisible (syntaxe ou type de champ invalide). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VOCABULARY_EXISTS : ce code existe déjà pour ce type. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_VALUE (kind absent ou autre que specialty ou audience), REQUIRED (code, labelFr), INVALID_FORMAT (code hors du format minuscule, chiffres et underscores, 2 à 40 caractères, commençant par une lettre), TOO_LONG (labelFr, labelEn, labelAr au-delà de 120 caractères), OUT_OF_RANGE (sortOrder hors de 0 à 32767). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/admin/vocabulary/directory/{kind}/{code}`

**Modifie les libellés, le rang ou l'activation d'une entrée du vocabulaire**

Admin avec double authentification active. Modification partielle : un champ absent reste inchangé, labelEn vide efface le libellé anglais et labelAr vide le libellé arabe. Une entrée désactivée disparaît de GET /api/vocabulary/directory et ne peut plus être choisie ni publiée ; on ne peut la désactiver que si aucune fiche publiée ne l'utilise. Le code et le type ne changent pas.

operationId : `updateAdminDirectoryVocabulary`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `kind` | path | `specialty` \| `audience` | oui | Type de l'entrée : specialty (spécialité) ou audience (public). |
| `code` | path | string | oui | Code de l'entrée à modifier. |

Corps (`application/json`) : [PatchRequest](#schema-patchrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [ItemDto](#schema-itemdto) (*/*) | Entrée mise à jour. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_BODY : corps JSON illisible (syntaxe ou type de champ invalide). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VOCABULARY_NOT_FOUND : type inconnu ou code inexistant pour ce type. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VOCABULARY_IN_USE : désactivation refusée, au moins une fiche publiée utilise ce code ; le champ usedByPublishedProfiles donne leur nombre. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : REQUIRED (labelFr vide), TOO_LONG (labelFr, labelEn, labelAr au-delà de 120 caractères), OUT_OF_RANGE (sortOrder hors de 0 à 32767). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-administration-verifications"></a>Administration : vérifications

### `GET /api/admin/verifications`

**Liste la file des dossiers de vérification à traiter**

Administrateur avec 2FA. Renvoie les dossiers de praticiens (jamais les administrateurs) dans l'état demandé : under_review (soumis, en attente de décision, par défaut) ou needs_more (complément demandé). Triés par date de soumission, à défaut par dernière mise à jour du compte : du plus ancien (oldest, par défaut) au plus récent (newest). overdue signale un dossier under_review en attente depuis plus de 2 jours ouvrés. Deux paginations au choix : par curseur opaque (cursor ; nextCursor null sur la dernière page) ou par numéro de page (page, à partir de 1) ; limit 50 par défaut, bornée à 1..200 sans erreur. total donne le nombre de dossiers du statut demandé.

operationId : `listAdminVerifications`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `status` | query | `under_review` \| `needs_more` | non | Statut des dossiers à lister : under_review (défaut) ou needs_more. Autre valeur : 422 INVALID_STATUS. |
| `sort` | query | `oldest` \| `newest` | non | Ordre de tri par date de soumission : oldest (défaut, du plus ancien au plus récent) ou newest. Autre valeur : 422 INVALID_SORT. |
| `cursor` | query | string | non | Curseur opaque (nextCursor de la page précédente, à renvoyer tel quel) ; absent pour la première page. Illisible : 422 INVALID_CURSOR. |
| `page` | query | integer (int32) | non | Numéro de la page à lire, 1 pour la première (pagination par numéro, avec total) ; ne se combine pas avec cursor (422 PAGE_WITH_CURSOR). Inférieur à 1 : 422 INVALID_PAGE. Au-delà de la dernière page : items vide. |
| `limit` | query | integer (int32) | non | Nombre maximal de dossiers par page : 50 par défaut, ramené dans l'intervalle 1 à 200 sans erreur. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [QueueDto](#schema-queuedto) (*/*) | Page de la file. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_STATUS (status, autre que under_review ou needs_more), INVALID_SORT (sort, autre que oldest ou newest), INVALID_CURSOR (cursor illisible), INVALID_PAGE (page inférieur à 1), PAGE_WITH_CURSOR (page et cursor ensemble). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/admin/verifications/{practitionerId}`

**Affiche le dossier de vérification d'un praticien**

Administrateur avec 2FA. Renvoie l'identité, les coordonnées, les justificatifs non retirés par le praticien (métadonnées seulement, le contenu s'ouvre par URL signée) et l'historique des décisions, quel que soit l'état de vérification du compte. Les comptes administrateurs n'ont pas de dossier (404). Aucune donnée patient.

operationId : `getAdminVerification`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `practitionerId` | path | string (uuid) | oui | Identifiant du praticien. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [DossierDto](#schema-dossierdto) (*/*) | Dossier du praticien. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_DOSSIER_NOT_FOUND : aucun praticien avec cet identifiant, ou compte administrateur. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/admin/verifications/{practitionerId}/decision`

**Approuve, demande un complément ou refuse un dossier**

Administrateur avec 2FA. Décision append-only sur un compte en under_review ou needs_more (409 sinon) : approved passe le compte à approved, needs_more à needs_more, rejected à rejected (compte désactivé, sessions révoquées, purge du compte planifiée 30 jours plus tard). approved exige que tous les justificatifs non purgés soient conformes, sauf force=true avec une note interne. Le praticien reçoit un e-mail, envoyé de façon asynchrone après l'enregistrement ; les fichiers du dossier sont purgés 90 jours après la décision. Réponse 201 sans en-tête Location.

operationId : `decideAdminVerification`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `practitionerId` | path | string (uuid) | oui | Identifiant du praticien dont le dossier est décidé. |

Corps (`application/json`) : [DecisionRequest](#schema-decisionrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [AdminDecisionDto](#schema-admindecisiondto) (*/*) | Décision enregistrée, avec le nouvel état de vérification du compte. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps absent ou JSON illisible (code propre à ce module). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_DOSSIER_NOT_FOUND : aucun praticien avec cet identifiant, ou compte administrateur. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_DOSSIER_NOT_REVIEWABLE : le compte n'est ni under_review ni needs_more ; ADMIN_APPROVAL_INCOMPLETE : approved sans force alors que des justificatifs ne sont pas conformes ou qu'il n'y en a aucun, la liste des identifiants à traiter est dans la propriété complémentaire pendingDocuments. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_KIND (kind), MESSAGE_REQUIRED (messageToPractitioner, pour needs_more et rejected), TOO_LONG (messageToPractitioner ou internalNote, plus de 4000 caractères), NOTE_REQUIRED (internalNote, pour approved avec force=true), TOO_LARGE (checklist, plus de 20 000 caractères sérialisée). Contrôlé avant la recherche du compte. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/admin/verifications/{practitionerId}/documents/{docId}`

**Qualifie un justificatif du dossier**

Administrateur avec 2FA. Pose l'état d'examen du justificatif : pending (à examiner), conform ou non_conform ; l'administrateur et la date de qualification sont enregistrés. Réponse 200 avec le justificatif à jour. Aucune restriction sur l'état de vérification du compte, et l'opération peut être répétée. La qualification n'envoie aucun e-mail : elle sert à la décision (approved exige que tous les justificatifs soient conformes, sauf force).

operationId : `reviewAdminDocument`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `practitionerId` | path | string (uuid) | oui | Identifiant du praticien propriétaire du justificatif. |
| `docId` | path | string (uuid) | oui | Identifiant du justificatif. |

Corps (`application/json`) : [ReviewRequest](#schema-reviewrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AdminDocumentDto](#schema-admindocumentdto) (*/*) | Justificatif à jour. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps absent ou JSON illisible (code propre à ce module). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_DOCUMENT_NOT_FOUND : justificatif inexistant, retiré par le praticien ou rattaché à un autre praticien. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; code de champ : INVALID_REVIEWED_STATUS (reviewedStatus, absent ou autre que pending, conform, non_conform). Contrôlé avant la recherche du justificatif. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/admin/verifications/{practitionerId}/documents/{docId}/file`

**Sert le justificatif déchiffré et consigne l'accès**

Administrateur avec 2FA, le même que celui qui a obtenu l'URL signée : exp et sig viennent de getAdminDocumentUrl et ne sont valables que 5 minutes. Le fichier est déchiffré à la volée et servi en ligne (Content-Disposition inline, Cache-Control no-store, X-Content-Type-Options nosniff) avec son type MIME d'origine. Chaque lecture écrit une ligne dans le journal d'accès aux documents et une ligne admin.document_read dans le journal d'administration.

operationId : `getAdminDocumentFile`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `practitionerId` | path | string (uuid) | oui | Identifiant du praticien propriétaire du justificatif. |
| `docId` | path | string (uuid) | oui | Identifiant du justificatif. |
| `exp` | query | integer (int64) | non | Échéance de l'URL signée, en secondes depuis l'epoch Unix (UTC), telle que reçue dans l'url de getAdminDocumentUrl. Absent ou dépassé : 403 ADMIN_SIGNED_URL_INVALID. |
| `sig` | query | string | non | Signature de l'URL, telle que reçue dans l'url de getAdminDocumentUrl. Absente ou invalide : 403 ADMIN_SIGNED_URL_INVALID. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | string (binary) (application/pdf) | Contenu du justificatif, avec son type MIME d'origine. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_SIGNED_URL_INVALID : exp ou sig absent, signature invalide, URL expirée ou émise pour un autre administrateur. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_DOCUMENT_NOT_FOUND : justificatif inexistant, retiré par le praticien ou rattaché à un autre praticien. |
| 410 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_DOCUMENT_PURGED : le fichier a été purgé, il n'existe plus. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/admin/verifications/{practitionerId}/documents/{docId}/url`

**Émet une URL signée de 5 minutes pour ouvrir un justificatif**

Administrateur avec 2FA. Renvoie un chemin relatif vers getAdminDocumentFile, signé pour cet administrateur et ce justificatif, valable 5 minutes (expiresAt). Rien n'est journalisé à l'émission : c'est l'ouverture du fichier qui est consignée. Le justificatif doit appartenir au praticien, ne pas avoir été retiré par lui (404) ni avoir été purgé (410).

operationId : `getAdminDocumentUrl`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `practitionerId` | path | string (uuid) | oui | Identifiant du praticien propriétaire du justificatif. |
| `docId` | path | string (uuid) | oui | Identifiant du justificatif. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AdminSignedUrlDto](#schema-adminsignedurldto) (*/*) | URL signée et son échéance. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_DOCUMENT_NOT_FOUND : justificatif inexistant, retiré par le praticien ou rattaché à un autre praticien. |
| 410 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ADMIN_DOCUMENT_PURGED : le fichier a été purgé, il n'existe plus. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-agenda"></a>Agenda

### `GET /api/agenda`

**Liste les rendez-vous du praticien sur une fenêtre de dates**

Session praticien. Rendez-vous du praticien courant dont le créneau chevauche la fenêtre [from, to[ (startsAt < to et endsAt > from : un rendez-vous à cheval sur une borne est inclus), triés par début. Les rendez-vous annulés sont exclus sauf includeCancelled=true. Fenêtre de 62 jours au plus, assez pour une grille mensuelle avec débords. busy est réservé aux indisponibilités externes et toujours vide dans cette version.

operationId : `window`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `from` | query | string (date-time) | non | Début de la fenêtre, inclus : date-heure ISO 8601 UTC. Obligatoire. |
| `to` | query | string (date-time) | non | Fin de la fenêtre, exclue : date-heure ISO 8601 UTC, strictement après from et au plus 62 jours après. Obligatoire. |
| `includeCancelled` | query | boolean | non | Vrai pour inclure les rendez-vous annulés. Défaut : faux. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AgendaWindowDto](#schema-agendawindowdto) (*/*) | Rendez-vous de la fenêtre. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : from ou to REQUIRED (absent) ; to INVALID_VALUE (to ne suit pas from) ; from, to, includeCancelled INVALID_FORMAT (valeur illisible). WINDOW_TOO_LARGE avec errors[0].field = to : la fenêtre dépasse 62 jours. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/agenda/freebusy`

**Indique les conflits et le voisinage d'un créneau**

Session praticien. Avant de créer un rendez-vous ou d'en déplacer un : rendez-vous actifs (planned, tentative) du praticien courant qui chevauchent [from, to[ (conflicts, jamais bloquants), dernier rendez-vous actif terminé au plus tard à from (previous) et premier commençant au plus tôt à to (next), tous deux le même jour calendaire que from dans le fuseau tz. excludeAppointmentId retire le rendez-vous déplacé de ses propres conflits et de son voisinage. Les annulés ne comptent jamais.

operationId : `freeBusy`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `from` | query | string (date-time) | non | Début du créneau, inclus : date-heure ISO 8601 UTC. Obligatoire. |
| `to` | query | string (date-time) | non | Fin du créneau, exclue : date-heure ISO 8601 UTC, strictement après from. Obligatoire. |
| `excludeAppointmentId` | query | string (uuid) | non | Rendez-vous à ignorer : celui qu'on déplace. Absent : aucun n'est ignoré. |
| `tz` | query | string | non | Fuseau IANA qui définit le jour calendaire de previous et next. Défaut : Europe/Paris. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [FreeBusyDto](#schema-freebusydto) (*/*) | Conflits et voisinage du créneau. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : from ou to REQUIRED (absent) ; to INVALID_VALUE (to ne suit pas from) ; tz INVALID_VALUE (fuseau inconnu) ; from, to, excludeAppointmentId INVALID_FORMAT (valeur illisible). WINDOW_TOO_LARGE avec errors[0].field = to : le créneau dépasse 62 jours. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/agenda/requests`

**Liste les demandes de rendez-vous en ligne en attente**

Session praticien. Demandes en ligne qui attendent une réponse (G Q74) : rendez-vous du praticien courant d'origine online au statut tentative qui commencent au plus tôt maintenant, triés par début puis identifiant, 100 au plus. Un rendez-vous à confirmer posé par le praticien (origin practitioner), une demande déjà confirmée (planned), annulée ou passée n'y figurent pas. Le praticien confirme une demande par POST /api/appointments/{id}/confirm et la refuse par POST /api/appointments/{id}/cancel.

operationId : `pendingRequests`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BookingRequestsDto](#schema-bookingrequestsdto) (*/*) | Demandes en attente, à venir. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/patients/{id}/appointments`

**Liste les rendez-vous à venir d'un patient et ses défauts de création**

Session praticien, propriétaire du patient. Rendez-vous actifs (planned, tentative) du praticien courant pour ce patient qui ne sont pas terminés à l'instant from (défaut : maintenant), triés par début, au plus limit (1 à 100, 20 par défaut). defaults donne la durée et la modalité à préremplir (suivi du patient, sinon préférence sessions.defaultDurationMin, sinon 60 minutes au cabinet) et le rythme du suivi, affiché tel quel.

operationId : `ofPatient`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `from` | query | string (date-time) | non | Instant de référence : date-heure ISO 8601 UTC ; seuls les rendez-vous qui se terminent après lui sont renvoyés. Absent : maintenant. |
| `limit` | query | integer (int32) | non | Nombre maximal de rendez-vous, de 1 à 100. Défaut : 20. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientAppointmentsDto](#schema-patientappointmentsdto) (*/*) | Rendez-vous du patient et défauts. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant du patient qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : limit OUT_OF_RANGE (hors 1 à 100) ; from, limit INVALID_FORMAT (valeur illisible). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-annuaire-public"></a>Annuaire public

### `GET /api/public/directory`

**Recherche les praticiens publiés de l'annuaire**

Public, sans session ; limité à 60 requêtes par minute et par IP (429 RATE_LIMITED). Ne rend que les profils publiés d'un praticien approuvé (suspendu, clos ou rejeté : ni listé, ni trouvé par q, ni compté). Les filtres se cumulent ; pour specialties, modalities, audiences et languages une fiche est retenue si elle a au moins une des valeurs demandées. Réponse paginée par page de 20 (page, totalPages) ; au plus 500 fiches sont examinées avant pagination : total et compteurs de toutes les facettes sont exacts jusqu'à 500 fiches, au-delà ils portent sur les 500 premières dans l'ordre du tri (G Q48). La facette specialties ignore le filtre specialties (compteur d'un code = résultats qu'il donnerait seul). 200 avec Cache-Control: max-age=60, public.

operationId : `searchPublicDirectory`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `q` | query | string | non | Texte libre, 100 caractères au plus : tous les mots doivent correspondre, dans le nom, les codes de spécialités (ex. anxiety), la ville ou la présentation, sans tenir compte des accents ; un nom proche est aussi retenu. Absent : pas de filtre texte. |
| `city` | query | string | non | Ville exacte, 100 caractères au plus, sans tenir compte de la casse ni des accents. Ignoré quand lat et lng sont fournis. |
| `lat` | query | number (double) | non | Latitude du point de recherche en degrés, de -90 à 90 ; va avec lng. Ne rend que les fiches dont la position est renseignée, dans radiusKm, avec distanceKm. En V1 aucune fiche n'a encore de position : un filtre lat/lng ne renvoie aucun résultat. |
| `lng` | query | number (double) | non | Longitude du point de recherche en degrés, de -180 à 180 ; va avec lat. |
| `radiusKm` | query | number (double) | non | Rayon de recherche en kilomètres autour de lat et lng, de 0 (exclu) à 1000. Défaut : 25. Sans effet quand lat et lng sont absents. |
| `professions` | query | string[] | non | Professions retenues parmi psychologist, psychiatrist, coach : valeurs séparées par des virgules ou paramètre répété, 20 au plus. Absent : toutes. |
| `specialties` | query | string[] | non | Spécialités retenues (codes actifs de GET /api/public/directory/vocabulary) : valeurs séparées par des virgules ou paramètre répété, 20 au plus. Une fiche est retenue si elle a au moins une des spécialités. Code inconnu ou désactivé : 422. Absent : toutes. |
| `modalities` | query | string[] | non | Modalités retenues parmi in_person, video, home : valeurs séparées par des virgules ou paramètre répété, 20 au plus. Absent : toutes. |
| `audiences` | query | string[] | non | Publics accueillis retenus (codes de GET /api/vocabulary/directory) : valeurs séparées par des virgules ou paramètre répété, 20 au plus. Absent : tous. |
| `languages` | query | string[] | non | Langues retenues, codes ISO 639-1 : valeurs séparées par des virgules ou paramètre répété, 20 au plus. Absent : toutes. |
| `accepting` | query | boolean | non | true pour ne garder que les praticiens qui acceptent de nouveaux patients (availability = accepting). Défaut : false. |
| `sort` | query | `relevance` \| `distance` \| `name` | non | Tri : relevance (pertinence du texte q, sinon publications les plus récentes), distance (plus proches d'abord, exige lat et lng, sinon ordre alphabétique) ou name (ordre alphabétique du nom affiché). Défaut : relevance. |
| `page` | query | integer (int32) | non | Numéro de page, à partir de 1 ; 20 résultats par page. Défaut : 1. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [SearchResult](#schema-searchresult) (*/*) | Page de résultats avec facettes. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_PARAMETERS : errors[] {field, message} (pas de code par champ) ; champs : sort (hors relevance, distance, name), q et city (plus de 100 caractères), lat et lng (l'un sans l'autre, ou hors de -90 à 90 et -180 à 180), radiusKm (hors de 0 exclu à 1000), professions, specialties, modalities, audiences, languages (plus de 20 valeurs), page (inférieure à 1), ou tout paramètre dont la valeur n'a pas le bon type (nombre, booléen). |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, code, message}, avec le champ specialties et le code INVALID_VALUE pour chaque code qui n'est pas une spécialité active de la liste fermée (GET /api/public/directory/vocabulary). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/public/directory/practitioners/{slug}`

**Rend la fiche publique d'un praticien publié**

Public, sans session ; limité à 60 requêtes par minute et par IP (429 RATE_LIMITED). Ne rend que les profils publiés. Téléphone, e-mail et adresse n'apparaissent que si le praticien a coché l'interrupteur correspondant, le numéro professionnel que s'il l'autorise ; les champs masqués sont null. 200 avec Cache-Control: max-age=60, public.

operationId : `getPublicPractitionerProfile`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `slug` | path | string | oui | Adresse publique (slug) du praticien, rendue par la recherche. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PublicProfile](#schema-publicprofile) (*/*) | Fiche publique du praticien. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PROFILE_NOT_FOUND : aucun profil publié avec cette adresse. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/public/directory/vocabulary`

**Liste les valeurs de l'annuaire public (libellés et codes des filtres)**

Public, sans session ; limité à 60 requêtes par minute et par IP (429 RATE_LIMITED). Même contenu que GET /api/vocabulary/directory (réservé aux praticiens) : spécialités et publics actifs, modalités et langues, avec leurs libellés français et anglais ; les codes sont ceux des filtres de GET /api/public/directory. Listes complètes, non paginées. Aucune donnée de praticien ni de patient. 200 avec Cache-Control: max-age=60, public.

operationId : `getPublicDirectoryVocabulary`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [DirectoryVocabularyDto](#schema-directoryvocabularydto) (*/*) | Listes fermées de l'annuaire. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : au-delà de 60 requêtes par minute et par IP. |

## <a id="tag-authentification"></a>Authentification

### `POST /api/auth/email/change`

**Change l'e-mail de connexion (session) ou corrige celui d'un compte non confirmé**

Deux variantes, même route. Avec une session (compte confirmé : docs_pending, under_review, needs_more ou approved) : corps { newEmail, password }, le compte est celui de la session (email est ignoré). Le mot de passe est vérifié : faux, il donne 422 INVALID_PASSWORD et compte dans un verrou propre au compte (5 échecs, 423 pendant 15 min, quelle que soit l'IP). Sinon la réponse est 202 dans tous les cas : un lien de confirmation (24 h, usage unique) part à la NOUVELLE adresse, et si cette adresse appartient déjà à un compte elle reçoit à la place l'e-mail « vous avez déjà un compte », sans que la réponse diffère. L'ancienne adresse reste valide pour se connecter jusqu'à la confirmation par POST /api/auth/email/confirm ; une nouvelle demande invalide le lien précédent (1 par minute, 5 par jour, au-delà rien ne part). Sans session (variante publique, compte email_pending) : corps { email, password, newEmail } ; réponse 202 dans tous les cas (compte inconnu, mot de passe faux, compte déjà confirmé, nouvelle adresse déjà prise, limite atteinte : aucune différence visible) ; seul un compte en email_pending change d'adresse, un nouveau lien de confirmation part à la nouvelle adresse (1 changement ou renvoi par minute, 5 par jour) ; les mots de passe faux comptent dans le verrou e-mail + IP du login (5 échecs, 423 pendant 15 min).

operationId : `changeEmail`

Corps (`application/json`) : [EmailChangeRequest](#schema-emailchangerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 202 | — | Demande acceptée ; l'adresse n'est changée que si les conditions sont réunies. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : INVALID_FIELD (password ou newEmail absent, email absent sans session, newEmail mal formé, champ trop long) ; INVALID_PASSWORD (champ password, variante avec session : mot de passe faux). |
| 423 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_LOCKED : verrouillage après 5 mots de passe faux (15 min), par compte avec session, par e-mail + IP sans ; retryAfterSeconds et en-tête Retry-After. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 10 demandes par heure depuis la même adresse IP. |

### `POST /api/auth/email/confirm`

**Confirme un lien reçu par e-mail : adresse du compte ou changement d'adresse**

Public. Consomme le jeton reçu par e-mail (usage unique, valable 24 h). Jeton d'inscription : le compte passe de email_pending à docs_pending et la confirmation est journalisée. Une session n'est ouverte (cookie SESSION HttpOnly posé dans la réponse, 12 h d'inactivité) que si la requête porte le cookie PSYMATE_REGISTRATION posé par l'inscription de ce compte, c'est-à-dire dans le navigateur qui s'est inscrit ; dans un autre navigateur l'adresse est confirmée sans session, et le praticien se connecte avec son mot de passe. Celui qui suit le lien n'est ainsi jamais connecté à un compte dont un autre a choisi le mot de passe. Jeton de changement d'adresse (POST /api/auth/email/change) : l'adresse de connexion bascule vers la nouvelle (l'ancienne ne permet plus de se connecter), email_changed est journalisé, les sessions du compte sont révoquées sauf celle qui porte l'appel si elle appartient à ce compte (aucune session n'est ouverte), et l'ancienne adresse reçoit un e-mail d'information. Un jeton déjà utilisé, expiré, inconnu ou remplacé par un renvoi donne 410.

operationId : `confirmEmail`

Corps (`application/json`) : [EmailConfirmRequest](#schema-emailconfirmrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Adresse confirmée ; pour une inscription suivie dans le navigateur qui s'est inscrit, session ouverte (cookie SESSION) ; dans un autre navigateur, ou pour un changement d'adresse, aucune session n'est ouverte. |
| 410 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TOKEN_INVALID_OR_EXPIRED : jeton inconnu, déjà utilisé, expiré ou remplacé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : INVALID_FIELD (token absent, vide ou de plus de 200 caractères). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 30 appels par heure aux routes de lien e-mail depuis la même adresse IP. |

### `POST /api/auth/email/resend`

**Renvoie l'e-mail de confirmation (202 dans tous les cas)**

Public. Réponse 202 identique que le compte existe ou non, qu'il soit déjà confirmé ou non, et que la limite soit atteinte : rien ne distingue un envoi réussi d'un refus silencieux. Seul un compte en email_pending reçoit un nouvel e-mail ; chaque renvoi invalide le lien précédent. Limites : 1 renvoi par minute et 5 par jour et par compte.

operationId : `resendEmail`

Corps (`application/json`) : [EmailResendRequest](#schema-emailresendrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 202 | — | Demande acceptée ; un e-mail part seulement si le compte est à confirmer. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : INVALID_FIELD (email absent, mal formé ou de plus de 254 caractères). |

### `POST /api/auth/login`

**Connexion par e-mail et mot de passe (code 2FA si activée)**

Public. Ouvre une session : cookie SESSION HttpOnly posé dans la réponse, valable 12 h d'inactivité, ou 30 jours avec rememberMe. Si la double authentification est active et que otp manque, réponse 202 {otpRequired: true} : renvoyer la requête avec otp (code TOTP ou code de secours). E-mail inconnu, mot de passe faux et code faux donnent la même réponse 401. Les états du compte (403) ne sont révélés qu'après un mot de passe correct. 5 échecs pour le même e-mail et la même IP : 423 pendant 15 min.

operationId : `login`

Corps (`application/json`) : [LoginRequest](#schema-loginrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [MeResponse](#schema-meresponse) (*/*) | Session ouverte ; le praticien connecté est renvoyé. |
| 202 | [OtpRequiredResponse](#schema-otprequiredresponse) (*/*) | Mot de passe correct, 2FA active et otp absent : aucune session ouverte, renvoyer la requête avec otp. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_CREDENTIALS : e-mail inconnu, mot de passe faux ou code 2FA faux (message unique). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse non confirmée ; ACCOUNT_SUSPENDED : compte refusé (rejected), suspendu (suspended) ou clos (closed), sessions révoquées (un recours via POST /api/me/appeal n'est possible que pour un compte refusé ou suspendu, pas pour un compte clos) ; PASSWORD_CHANGE_REQUIRED : mot de passe à usage unique à remplacer d'abord via POST /api/auth/password/change. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : INVALID_FIELD (email ou password absent ou trop long, otp de plus de 32 caractères). |
| 423 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_LOCKED : verrouillage après 5 échecs pour cet e-mail et cette IP (15 min) ; retryAfterSeconds et en-tête Retry-After. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 30 tentatives de connexion en 5 minutes depuis la même adresse IP. |

### `POST /api/auth/logout`

**Ferme la session courante**

Public : répond 204 même sans session valide (idempotent). Invalide la session serveur portée par le cookie SESSION ; les autres appareils restent connectés.

operationId : `logout`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Session fermée (ou déjà absente). |

### `GET /api/auth/me`

**Praticien connecté (identité, profession, statut, rôle, 2FA)**

Session praticien, y compris tant que l'e-mail n'est pas confirmé. L'identité et le statut de vérification sont ceux mémorisés dans la session : le statut peut être en retard, utiliser GET /api/auth/session pour l'état à jour. Le rôle, twoFactorEnabled et passwordChangeRequired sont relus en base à chaque appel, pour que le shell web sache d'emblée si le compte est administrateur, si la double authentification est active et si un changement de mot de passe est imposé. Ces trois champs sont en lecture seule : aucun corps de requête ne les accepte.

operationId : `me`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [MeResponse](#schema-meresponse) (*/*) | Praticien de la session courante. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué) ; INVALID_CREDENTIALS : le compte de la session n'existe plus. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/auth/password-reset/confirm`

**Définit un nouveau mot de passe à partir du lien reçu par e-mail**

Public. Consomme le jeton (usage unique, 30 minutes). Le jeton n'est consommé que si le nouveau mot de passe respecte la politique. Succès : mot de passe remplacé, obligation de changement d'un mot de passe à usage unique levée, toutes les sessions du compte révoquées ; aucune session n'est ouverte (se connecter via POST /api/auth/login).

operationId : `confirmReset`

Corps (`application/json`) : [PasswordResetConfirmRequest](#schema-passwordresetconfirmrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Mot de passe remplacé, sessions révoquées. |
| 410 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TOKEN_INVALID_OR_EXPIRED : jeton inconnu, déjà utilisé, expiré ou remplacé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PASSWORD_POLICY avec errors[] sur le champ password et les codes PASSWORD_TOO_SHORT, PASSWORD_CASE, PASSWORD_COMPROMISED, PASSWORD_CONTAINS_PERSONAL_DATA ; VALIDATION_FAILED avec errors[] : INVALID_FIELD (token ou password absent ou trop long). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 10 essais par heure depuis la même adresse IP. |

### `POST /api/auth/password-reset/request`

**Demande un lien de réinitialisation du mot de passe (202 dans tous les cas)**

Public. Réponse 202 identique que l'adresse corresponde à un compte ou non : elle ne révèle jamais l'existence du compte. Si le compte existe, un e-mail contient un lien à usage unique valable 30 minutes ; une nouvelle demande invalide le lien précédent.

operationId : `requestReset`

Corps (`application/json`) : [PasswordResetRequest](#schema-passwordresetrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 202 | — | Demande acceptée ; un e-mail part seulement si le compte existe. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : INVALID_FIELD (email absent, mal formé ou de plus de 254 caractères). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 10 demandes par heure depuis la même adresse IP, ou plus de 3 par heure pour la même adresse e-mail (que le compte existe ou non) ; le lien déjà envoyé reste valable. |

### `POST /api/auth/password/change`

**Change le mot de passe (public : e-mail + mot de passe actuel)**

Public, sans session : email + currentPassword prouvent l'identité (+ otp si la 2FA est active ; s'il manque, 202 {otpRequired: true}). Sert notamment à remplacer le mot de passe à usage unique d'un compte de bootstrap (403 PASSWORD_CHANGE_REQUIRED au login). Les contrôles du nouveau mot de passe qui ne dépendent que de la requête (longueur, casse, mots de passe courants, e-mail, identique à l'actuel) passent avant les identifiants : ces 422 ne consomment ni code 2FA ni essai ; le contrôle du prénom et du nom (PASSWORD_CONTAINS_PERSONAL_DATA) n'a lieu qu'après, le code 2FA peut alors être consommé. Succès : toutes les sessions du compte sont révoquées, aucune n'est ouverte (se reconnecter via POST /api/auth/login). Mêmes refus 403 et même verrou 423 que le login (5 échecs, 15 min).

operationId : `changePassword`

Corps (`application/json`) : [PasswordChangeRequest](#schema-passwordchangerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 202 | [OtpRequiredResponse](#schema-otprequiredresponse) (*/*) | Mot de passe actuel correct, 2FA active et code manquant. |
| 204 | object (*/*) | Mot de passe changé, sessions révoquées, aucune session ouverte. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_CREDENTIALS : e-mail inconnu, mot de passe actuel faux ou code 2FA faux (message unique). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse non confirmée ; ACCOUNT_SUSPENDED : compte refusé, suspendu ou clos. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PASSWORD_POLICY avec errors[] sur le champ password et les codes PASSWORD_TOO_SHORT, PASSWORD_CASE, PASSWORD_COMPROMISED, PASSWORD_CONTAINS_PERSONAL_DATA ; VALIDATION_FAILED avec errors[] : PASSWORD_UNCHANGED (newPassword identique au mot de passe actuel), INVALID_FIELD (champ du corps absent ou trop long). |
| 423 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_LOCKED : verrouillage après 5 échecs pour cet e-mail et cette IP (15 min) ; retryAfterSeconds et en-tête Retry-After. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 10 demandes par heure depuis la même adresse IP. |

### `POST /api/auth/register`

**Inscription d'un praticien (ouverte, sans code d'invitation)**

Public, sans session. Crée un compte au statut email_pending et envoie un e-mail de confirmation (lien valable 24 h) ; la réponse est identique que l'adresse soit déjà inscrite ou non (anti-énumération : dans ce cas l'adresse reçoit un e-mail « compte existant »). Aucune session n'est ouverte : confirmer l'adresse via POST /api/auth/email/confirm. La réponse pose le cookie PSYMATE_REGISTRATION (HttpOnly, 7 jours), qui marque le navigateur de l'inscription : le lien de confirmation n'ouvre une session que dans ce navigateur. Les consentements CGU et confidentialité (consents) sont obligatoires et consignés. Langue des e-mails : en-tête Accept-Language (anglais si préféré, français sinon).

operationId : `register`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `Accept-Language` | header | string | non | Langue des e-mails envoyés : en si la langue préférée est l'anglais, fr sinon (ou si l'en-tête est absent). |

Corps (`application/json`) : [RegisterRequest](#schema-registerrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [RegisterResponse](#schema-registerresponse) (*/*) | Inscription enregistrée (ou adresse déjà connue : réponse identique), e-mail envoyé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_FIELD (champ du corps absent, trop long, e-mail mal formé, profession hors liste, consents.terms ou consents.privacy différent de true), PHONE_INVALID (phone), ADDRESS_REQUIRED (address, sauf remoteOnly), REQUIRED (address.street, address.city), POSTAL_CODE_INVALID (address.postalCode) ; PASSWORD_POLICY avec errors[] sur le champ password et les codes PASSWORD_TOO_SHORT, PASSWORD_CASE, PASSWORD_COMPROMISED, PASSWORD_CONTAINS_PERSONAL_DATA. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 10 inscriptions par heure depuis la même adresse IP. |

### `GET /api/auth/session`

**État courant de la session (statut de vérification à jour)**

Session praticien, y compris tant que l'e-mail n'est pas confirmé. Relit le compte en base : si le statut de vérification ou l'adresse e-mail ont changé depuis l'ouverture de la session (confirmation depuis un autre navigateur, décision d'un administrateur), la session est rafraîchie. emailConfirmed vaut false tant que le statut est email_pending.

operationId : `session`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [SessionResponse](#schema-sessionresponse) (*/*) | État à jour de la session. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué) ; INVALID_CREDENTIALS : le compte de la session n'existe plus. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/auth/sessions/revoke-others`

**Déconnecte tous les autres appareils (la session courante est conservée)**

Session praticien. Supprime les sessions du compte autres que celle qui porte l'appel et consigne l'opération (session_revoked). Renvoie le nombre de sessions révoquées, 0 s'il n'y en avait pas d'autre.

operationId : `revokeOtherSessions`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [RevokedSessionsResponse](#schema-revokedsessionsresponse) (*/*) | Autres sessions révoquées ; revoked = leur nombre. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/auth/signup`

**Alias déprécié de l'inscription d'un praticien**

Même contrat, mêmes codes et mêmes effets que POST /api/auth/register ; utiliser /api/auth/register.

operationId : `signup`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `Accept-Language` | header | string | non | Langue des e-mails envoyés : en si la langue préférée est l'anglais, fr sinon (ou si l'en-tête est absent). |

Corps (`application/json`) : [RegisterRequest](#schema-registerrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [RegisterResponse](#schema-registerresponse) (*/*) | Inscription enregistrée (ou adresse déjà connue : réponse identique), e-mail envoyé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_FIELD (champ du corps absent, trop long, e-mail mal formé, profession hors liste, consents.terms ou consents.privacy différent de true), PHONE_INVALID (phone), ADDRESS_REQUIRED (address, sauf remoteOnly), REQUIRED (address.street, address.city), POSTAL_CODE_INVALID (address.postalCode) ; PASSWORD_POLICY avec errors[] sur le champ password et les codes PASSWORD_TOO_SHORT, PASSWORD_CASE, PASSWORD_COMPROMISED, PASSWORD_CONTAINS_PERSONAL_DATA. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 10 inscriptions par heure depuis la même adresse IP. |

## <a id="tag-chronologie"></a>Chronologie

### `GET /api/patients/{id}/timeline`

**Liste la chronologie du patient par fenêtre de dates et curseur**

Session praticien, propriétaire du patient. Entrées non archivées dont le début d'occurrence est dans [from, to[, de la plus récente à la plus ancienne. Brouillons inclus (draftsOnly=true pour eux seuls) ; entrées privées exclues sauf includePrivate=true. Dans une même liste de filtres (types, emotions, tags), un élément doit correspondre à l'une des valeurs ; les trois filtres se cumulent. Les facettes portent sur toute la fenêtre filtrée ; ongoingSituations liste les situations, terminées ou non, dont la plage chevauche la fenêtre (ongoing = true pour celles sans fin ; seuls les filtres de brouillon et de visibilité s'y appliquent). Curseur opaque : renvoyer nextCursor dans cursor, nextCursor null sur la dernière page. limit : 1 à 200, 50 par défaut.

operationId : `getTimeline`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `from` | query | string (date-time) | non | Début de la fenêtre, inclus, sur le début d'occurrence : date-heure ISO 8601 UTC. Absent : sans borne. |
| `to` | query | string (date-time) | non | Fin de la fenêtre, exclue, sur le début d'occurrence : date-heure ISO 8601 UTC. Ne doit pas précéder from. Absent : sans borne. |
| `types` | query | string[] | non | Types à garder : note, event, situation, feeling, session, medication. Valeurs séparées par des virgules ou paramètre répété. Absent : tous les types. |
| `emotions` | query | string[] | non | Codes d'émotion à garder : seuls les ressentis de ces émotions sont renvoyés, les autres types sont exclus tant que ce filtre est donné. Valeurs séparées par des virgules ou paramètre répété. Absent : sans filtre. |
| `tags` | query | string[] | non | Libellés de tags à garder. Valeurs séparées par des virgules ou paramètre répété. Un libellé inconnu ne correspond à rien. Absent : sans filtre. |
| `draftsOnly` | query | boolean | non | Vrai pour ne garder que les brouillons. Défaut : faux (brouillons inclus). |
| `includePrivate` | query | boolean | non | Vrai pour inclure les entrées privées. Défaut : faux (exclues). |
| `cursor` | query | string | non | Curseur opaque de la page suivante, tel que renvoyé dans nextCursor. Absent : première page. |
| `limit` | query | integer (int32) | non | Nombre maximal d'éléments par page, de 1 à 200. Défaut : 50. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [TimelinePageDto](#schema-timelinepagedto) (*/*) | Page de chronologie avec facettes. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant du patient qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message}, une erreur par paramètre fautif : limit OUT_OF_RANGE (hors 1 à 200) ; from INVALID_TIME (from après to) ; types INVALID_VALUE (type inconnu) ; cursor INVALID_VALUE (curseur illisible) ; from, to, limit, draftsOnly, includePrivate INVALID_FORMAT (valeur illisible). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/patients/{id}/timeline/summary`

**Résume la chronologie du patient par mois ou par année**

Session praticien, propriétaire du patient. Pour chaque période UTC non vide : nombre d'entrées par type, nombre de ressentis et intensité moyenne. Entrées non archivées dont le début d'occurrence est dans [from, to[, brouillons inclus, entrées privées exclues sauf includePrivate=true. Calculé à la volée, sans pagination, de la période la plus ancienne à la plus récente.

operationId : `getTimelineSummary`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `granularity` | query | `month` \| `year` | non | Granularité du résumé : month (un groupe par mois) ou year (par année). Obligatoire, en minuscules. |
| `from` | query | string (date-time) | non | Début de la fenêtre, inclus, sur le début d'occurrence : date-heure ISO 8601 UTC. Absent : sans borne. |
| `to` | query | string (date-time) | non | Fin de la fenêtre, exclue, sur le début d'occurrence : date-heure ISO 8601 UTC. Ne doit pas précéder from. Absent : sans borne. |
| `includePrivate` | query | boolean | non | Vrai pour inclure les entrées privées. Défaut : faux (exclues). |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [TimelineSummaryDto](#schema-timelinesummarydto) (*/*) | Résumé par période. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant du patient qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : granularity INVALID_VALUE (absente, ou hors month et year) ; from INVALID_TIME (from après to) ; from, to, includePrivate INVALID_FORMAT (valeur illisible). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-contact-public"></a>Contact public

### `POST /api/public/directory/practitioners/{slug}/contact`

**Envoie un message au praticien (relayé par e-mail, non rattaché à un dossier)**

Public, sans session ; limité à 5 envois par heure et par IP (429 RATE_LIMITED avec Retry-After), en plus de 60 requêtes par minute et par IP. Répond 202 sans corps pour tout envoi bien formé, y compris un envoi ignoré en silence et sans trace : honeypot rempli, formulaire soumis en moins de 3 secondes ou dans le futur, profil inconnu ou non publié, praticien sans adresse de réception. Sinon le message est enregistré puis relayé par e-mail à l'adresse de contact du profil, à défaut à celle du compte ; un échec d'envoi ne remonte jamais au visiteur. Les demandes enregistrées sont purgées après 30 jours.

operationId : `submitContactRequest`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `slug` | path | string | oui | Adresse publique (slug) du praticien destinataire. |

Corps (`application/json`) : [SubmitContactRequest](#schema-submitcontactrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 202 | — | Accepté, ou ignoré en silence ; aucun corps. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_BODY : corps JSON illisible (syntaxe ou type de champ invalide). |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, message} (pas de code par champ) ; champs : name, email, message (absent, vide ou trop long), email (adresse invalide), subject (plus de 200 caractères), consent (absent ou différent de true), formShownAt (absent). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 5 envois par heure depuis cette adresse IP ; en-tête Retry-After et champ retryAfterSeconds en secondes. |

## <a id="tag-double-authentification"></a>Double authentification

### `POST /api/me/2fa/disable`

**Désactive la 2FA (mot de passe et code TOTP ou de secours)**

Session praticien dont la 2FA est active, hors administrateur (la 2FA est obligatoire pour un compte admin : 409 TWO_FACTOR_REQUIRED_FOR_ADMIN, refus avant tout contrôle de code). Exige le mot de passe actuel et un code TOTP ou un code de secours non utilisé. Succès : le secret et tous les codes de secours sont retirés. 5 échecs d'affilée verrouillent les essais 15 min (423).

operationId : `disableTwoFactor`

Corps (`application/json`) : [TwoFactorDisableRequest](#schema-twofactordisablerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | 2FA désactivée, codes de secours retirés. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TWO_FACTOR_NOT_ENABLED : la 2FA n'est pas active ; TWO_FACTOR_REQUIRED_FOR_ADMIN : un compte administrateur ne peut pas désactiver sa 2FA. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : INVALID_PASSWORD (password), INVALID_CODE (code TOTP ou de secours incorrect), INVALID_FIELD (champ absent ou trop long). |
| 423 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_LOCKED : 5 échecs, essais verrouillés 15 min ; retryAfterSeconds et en-tête Retry-After. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/2fa/enable`

**Génère le secret TOTP (en attente) et l'URI otpauth:// du QR code**

Session praticien. Première étape d'activation : génère un secret en attente et renvoie le secret Base32 et l'URI otpauth:// du QR code, montrés une seule fois. La 2FA n'est pas active tant que POST /api/me/2fa/verify n'a pas validé un premier code ; rappeler cette route avant la vérification remplace le secret en attente.

operationId : `enableTwoFactor`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [TwoFactorEnableResponse](#schema-twofactorenableresponse) (*/*) | Secret en attente généré ; la 2FA n'est pas encore active. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TWO_FACTOR_ALREADY_ENABLED : la double authentification est déjà active. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/2fa/recovery-codes/regenerate`

**Remplace les codes de secours par 10 nouveaux (anciens invalidés)**

Session praticien dont la 2FA est active. Invalide tous les codes de secours existants et renvoie 10 nouveaux codes en clair, montrés une seule fois. Aucun mot de passe ni code n'est redemandé.

operationId : `regenerateRecoveryCodes`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [RecoveryCodesResponse](#schema-recoverycodesresponse) (*/*) | Nouveaux codes de secours, renvoyés une seule fois. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TWO_FACTOR_NOT_ENABLED : la 2FA n'est pas active. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/2fa/verify`

**Vérifie le premier code, active la 2FA et renvoie 10 codes de secours (une fois)**

Session praticien. Deuxième étape d'activation, après POST /api/me/2fa/enable : valide le code TOTP à 6 chiffres, active la 2FA et renvoie 10 codes de secours en clair, montrés une seule fois. Ce code ne pourra pas être rejoué au login dans la même fenêtre de 30 s. 5 codes faux en 15 minutes verrouillent les essais 15 min (423).

operationId : `verifyTwoFactor`

Corps (`application/json`) : [TwoFactorVerifyRequest](#schema-twofactorverifyrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [RecoveryCodesResponse](#schema-recoverycodesresponse) (*/*) | 2FA activée ; les 10 codes de secours sont renvoyés une seule fois. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TWO_FACTOR_ALREADY_ENABLED : 2FA déjà active ; TWO_FACTOR_NOT_STARTED : aucun secret en attente, appeler enable d'abord. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : INVALID_CODE (code TOTP incorrect ou déjà utilisé), INVALID_FIELD (code absent ou de plus de 32 caractères). |
| 423 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_LOCKED : 5 codes faux, essais verrouillés 15 min ; retryAfterSeconds et en-tête Retry-After. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-entrees"></a>Entrées

### `GET /api/entries/{id}`

**Lit une entrée avec sa version courante, son détail et ses tags**

Session praticien, propriétaire du patient de l'entrée. Une entrée archivée reste lisible (archivedAt renseigné). Les liens ne sont pas inclus (links est null) : voir GET /api/entries/{id}/links. authorType est en lecture seule.

operationId : `getEntry`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de l'entrée. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EntryDto](#schema-entrydto) (*/*) | Entrée complète. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant de l'entrée qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : l'entrée appartient au dossier d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_NOT_FOUND : entrée inexistante. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/entries/{id}`

**Corrige une entrée par une nouvelle version ou en place pendant la grâce**

Session praticien, propriétaire du patient de l'entrée. Les champs absents sont inchangés ; occurred et tags sont remplacés en entier, les détails fusionnés champ par champ. Règle de grâce de 1 h 15 après la création : même auteur, entrée sans lien ni autre version, la modification est faite en place (pas de nouvelle version) ; sinon une nouvelle version est créée (reason conservé). Un changement de tags seul ou sans effet ne crée jamais de version. Une entrée archivée ne se corrige pas. authorType, submissionId et links sont refusés.

operationId : `patchEntry`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de l'entrée. |

Corps (`application/json`) : [PatchEntryRequest](#schema-patchentryrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EntryDto](#schema-entrydto) (*/*) | Entrée corrigée, version courante à jour. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant de l'entrée qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : l'entrée appartient au dossier d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_NOT_FOUND : entrée inexistante. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_ARCHIVED : l'entrée est archivée, la restaurer d'abord. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message}. Codes : REQUIRED (titre d'un event ou d'une situation, texte d'une note, champ minimal du détail), OUT_OF_RANGE, INVALID_VALUE (status, visibility, occurred.precision), INVALID_FORMAT (date ou UUID illisible), INVALID_TIME (occurred.to avant occurred.from), UNKNOWN_EMOTION (feeling.emotionCode), UNKNOWN_TAG (tags[i]), UNKNOWN_FIELD (authorType ou submissionId envoyé), NOT_SUPPORTED_ON_PATCH (links envoyé), DETAIL_NOT_ALLOWED (détail d'un autre type que l'entrée). Code racine INVALID_TIME, errors[0].field = occurred : période sans libellé ou sans fin, phase de vie inconnue ou patient sans date de naissance. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/entries/{id}`

**Archive une entrée sans la supprimer physiquement**

Session praticien, propriétaire du patient de l'entrée. Suppression logique : l'entrée reste lisible (archivedAt) et restaurable, mais sort de la chronologie, de l'export et des corrections. Idempotent : archiver une entrée déjà archivée renvoie aussi 204.

operationId : `archiveEntry`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de l'entrée. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Entrée archivée (ou déjà archivée). |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant de l'entrée qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : l'entrée appartient au dossier d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_NOT_FOUND : entrée inexistante. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/entries/{id}/restore`

**Restaure une entrée archivée**

Session praticien, propriétaire du patient de l'entrée. L'entrée redevient visible et corrigeable (archivedAt null). Idempotent : restaurer une entrée non archivée renvoie 200 sans rien changer. Sans corps de requête.

operationId : `restoreEntry`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de l'entrée. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EntryDto](#schema-entrydto) (*/*) | Entrée restaurée (archivedAt null). |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant de l'entrée qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : l'entrée appartient au dossier d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_NOT_FOUND : entrée inexistante. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/entries/{id}/versions`

**Liste les versions d'une entrée, de la plus récente à la plus ancienne**

Session praticien, propriétaire du patient de l'entrée. Renvoie toutes les versions, sans pagination, y compris pour une entrée archivée. Une modification faite en place pendant la fenêtre de grâce de 1 h 15 ne crée pas de version.

operationId : `listEntryVersions`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de l'entrée. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EntryVersionDto](#schema-entryversiondto)[] (*/*) | Versions de l'entrée, la plus récente en premier. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant de l'entrée qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : l'entrée appartient au dossier d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_NOT_FOUND : entrée inexistante. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/patients/{id}/entries`

**Crée une entrée clinique dans le dossier du patient**

Session praticien, propriétaire du patient. L'entrée appartient à une séance : sessionId explicite, sinon la séance courante du patient (SESSION_REQUIRED s'il n'en a aucune). Un corps de type session démarre une séance (une seule ouverte à la fois). Les liens demandés (links, 20 au plus) sont posés dans la même transaction, tout ou rien. authorType et submissionId sont en lecture seule (UNKNOWN_FIELD). Réponse 201 avec Location et liens posés dans links.

operationId : `createEntry`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : [CreateEntryRequest](#schema-createentryrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [EntryDto](#schema-entrydto) (*/*) | Entrée créée ; en-tête Location = /api/entries/{id} de la nouvelle entrée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant du patient qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : le patient (ou l'entrée cible d'un lien) appartient à un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_ALREADY_OPEN : type session demandé alors qu'une séance est déjà ouverte pour ce patient. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message}, un par champ. Codes : REQUIRED, OUT_OF_RANGE (intensité hors 0 à 10, plus de 20 liens), INVALID_VALUE (session.modality, type, status, visibility, occurred.precision, links[i].direction), INVALID_FORMAT (date ou UUID illisible), INVALID_TIME (occurred.to avant occurred.from), UNKNOWN_EMOTION (feeling.emotionCode), UNKNOWN_TAG (tags[i]), UNKNOWN_FIELD (authorType ou submissionId envoyé), DETAIL_NOT_ALLOWED (feeling, medication ou session d'un autre type), NOT_ALLOWED_ON_CREATE (title, body, tags, links, session.durationMin sur une séance), SESSION_NOT_ALLOWED (sessionId sur une séance). Liens refusés (champ links[i].linkType ou links[i].targetId, allowedLinkTypes = liste de codes de type, ex. ["triggers","co_occurs"], pour LINK_TYPE_NOT_ALLOWED) : ENTRY_NOT_FOUND, SELF_LINK, DIFFERENT_PATIENT, UNKNOWN_LINK_TYPE, LINK_TYPE_NOT_ALLOWED, LINK_EXISTS, ENTRY_ARCHIVED. Codes portés par le code racine, errors[0].field renseigné : SESSION_REQUIRED et SESSION_INVALID (sessionId), INVALID_TIME (occurred : période sans libellé ou sans fin, phase de vie inconnue ou patient sans date de naissance). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-export-de-compte"></a>Export de compte

### `POST /api/me/export`

**Lance l'export asynchrone de tous les patients du compte**

Public pour la chaîne de sécurité, contrôle fait par la route : compte approuvé connecté (session praticien, corps ignoré), ou compte refusé ou suspendu sans session, qui fournit {email, password, otp?} dans le corps. Un seul export en cours par compte. Réponse 202 asynchrone : jobId et statusUrl à interroger (GET /api/me/export/{jobId}), ou otpRequired sans création de job si la double authentification est active et que otp manque. Le statusUrl ne porte un jeton que pour un compte identifié par ses identifiants ; un compte connecté suit et télécharge avec sa session. Le zip (patients.md, puis un .md et un .pdf par patient) est conservé chiffré 7 jours. Ses documents sont en français quelle que soit la langue demandée : quand Accept-Language demande l'arabe (ar), ils sont rendus en français (G Q102) ; le passage à l'arabe est proposé pour un second temps. Verrouillage de 15 minutes après 5 échecs d'authentification (423 Retry-After).

operationId : `requestAccountExport`

Corps (`application/json`) : [AccountExportRequest](#schema-accountexportrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 202 | object (application/json) | Deux corps possibles : {jobId, statusUrl} quand le job est créé ; {otpRequired: true} quand le code de double authentification manque (aucun job créé). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_CREDENTIALS : identifiants incorrects ou code 2FA faux. |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EXPORT_IN_PROGRESS : un export de ce compte est déjà en file ou en cours ; ACCOUNT_NOT_SUSPENDED : le compte n'est ni refusé ni suspendu (approuvé, en cours de vérification ou clos) : se connecter normalement. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : email et password REQUIRED quand il n'y a ni session ni identifiants dans le corps. |
| 423 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_LOCKED : 5 échecs d'identification en 15 minutes, réessayer après Retry-After. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 10 demandes par heure depuis la même adresse IP. |

### `GET /api/me/export/{jobId}`

**Donne le statut d'un export de compte**

Public pour la chaîne de sécurité : praticien connecté propriétaire du job, ou porteur du paramètre token du statusUrl si le compte est refusé ou suspendu (sans session) ; pour un compte qui peut se connecter, le jeton seul ne suffit pas. À interroger jusqu'à ce que status vaille done ou failed. downloadUrl n'est renseigné que si le job est terminé et le fichier encore conservé (7 jours) ; le lien lui-même ne vaut qu'une heure, chaque lecture du statut en donne un nouveau. Un job inconnu, d'un autre praticien ou un jeton faux donnent le même 404, pour ne rien révéler.

operationId : `getAccountExport`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `jobId` | path | string (uuid) | oui | Identifiant du job d'export. |
| `token` | query | string | non | Jeton de suivi porté par le statusUrl, pour un compte sans session. Inutile quand le praticien propriétaire du job est connecté. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [ExportStatusDto](#schema-exportstatusdto) (*/*) | Statut du job d'export. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EXPORT_NOT_FOUND : job inconnu, d'un autre praticien, ou jeton token absent ou invalide. |

### `GET /api/me/export/{jobId}/file`

**Télécharge le zip d'un export de compte par son URL signée**

Public pour la chaîne de sécurité : l'autorisation est la signature (paramètres exp et sig) de la downloadUrl renvoyée par GET /api/me/export/{jobId}, valable une heure, et, pour un compte qui peut se connecter, la session de son propriétaire en plus (un compte refusé ou suspendu n'a que le lien). Renvoie le zip déchiffré en pièce jointe (Content-Disposition attachment, nom export-psymate-AAAAMMJJ.zip). Passé l'échéance ou une fois le fichier purgé : 410.

operationId : `downloadAccountExport`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `jobId` | path | string (uuid) | oui | Identifiant du job d'export. |
| `exp` | query | string | non | Échéance du lien, en secondes depuis l'epoch UTC, telle que signée. |
| `sig` | query | string | non | Signature du lien, telle que renvoyée dans downloadUrl. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | string (binary) (application/zip) | Zip en pièce jointe : patients.md, puis un .md et un .pdf par patient. |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SIGNED_URL_INVALID : signature ou échéance absente, falsifiée ou illisible, job inconnu ou non terminé, lien de plus d'une heure (relire le statut pour en obtenir un nouveau), ou session du propriétaire absente pour un compte qui peut se connecter. |
| 410 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EXPORT_EXPIRED : échéance du fichier passée (7 jours) ou fichier purgé. |

## <a id="tag-export-patient"></a>Export patient

### `GET /api/patients/{id}/export`

**Exporte le dossier du patient en Markdown ou en PDF**

Session praticien, propriétaire du patient. Le fichier est généré à la volée et renvoyé en pièce jointe (Content-Disposition attachment, nom export-nom-AAAAMMJJ.md ou .pdf). Il contient les séances et les entrées en ordre chronologique, avec le texte de leur version courante. Les entrées privées et archivées n'en sortent jamais, et un lien vers une entrée non exportée est omis. Langue du document : Accept-Language (français par défaut). Quand Accept-Language demande l'arabe (ar), le document est rendu en français (G Q102) ; le passage à l'arabe est proposé pour un second temps. Le PDF est au thème clair. Aucune pagination.

operationId : `exportPatient`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `format` | query | `md` \| `pdf` | non | Format du fichier : md (Markdown, text/markdown) ou pdf (application/pdf). Obligatoire ; la casse est ignorée. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | string (binary) (application/pdf) | Fichier en pièce jointe : text/markdown (md) ou application/pdf (pdf). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : format INVALID_VALUE (paramètre absent, vide ou différent de md et pdf). La propriété du patient est vérifiée avant le format. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |
| 500 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EXPORT_FAILED : génération du PDF impossible. |

## <a id="tag-facturation-chiffres"></a>Facturation : chiffres

### `GET /api/billing/summary`

**Chiffres du bandeau de la facturation**

Session praticien. Mois courant au jour de Europe/Paris : encaissé (paiements non annulés reçus ce mois, remboursements déduits) et nombre de paiements ; restes dus et nombre de factures émises concernées ; retards (échéance passée, reste dû positif) et jours de retard de la plus ancienne ; séances à facturer, somme de leurs tarifs (G Q87) et nombre de séances sans tarif.

operationId : `billingSummary`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillingSummaryDto](#schema-billingsummarydto) (*/*) | Les chiffres. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/patients/{id}/billing`

**Facturation d'un patient**

Session praticien. Pour la fiche d'un patient (archivé compris) : somme des restes dus de ses factures émises et leur nombre, échéance la plus proche d'une facture avec un reste dû, nombre de séances à facturer, tarif commun (son tarif, sinon le prix de la prestation par défaut) et son origine, destinataire par défaut d'une nouvelle facture.

operationId : `patientBilling`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientBillingDto](#schema-patientbillingdto) (*/*) | La facturation du patient. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant ou d'un autre praticien. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-facturation-factures"></a>Facturation : factures

### `GET /api/invoices`

**Liste les factures**

Session praticien. Factures et avoirs du praticien : brouillons d'abord, puis date d'émission décroissante, puis identifiant ; pagination par curseur. Statut calculé (draft, due, partial, paid, void ; issued pour un avoir) et retard au jour de Europe/Paris. q cherche, sans tenir compte de la casse ni des accents, dans le numéro, le nom du destinataire et le nom affiché du patient.

operationId : `listInvoices`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `status` | query | string | non | Statut calculé : draft, due, partial, paid ou void. Absent : tous (avoirs compris). |
| `overdue` | query | boolean | non | true : en retard seulement ; false : pas en retard. |
| `kind` | query | string | non | Nature : invoice ou credit_note. Absent : les deux. |
| `patientId` | query | string (uuid) | non | Un seul patient. |
| `q` | query | string | non | Recherche, 2 à 100 caractères : numéro, nom du destinataire ou nom affiché du patient. |
| `from` | query | string (date) | non | Date d'émission minimale incluse (AAAA-MM-JJ). |
| `cursor` | query | string | non | Curseur opaque (nextCursor de la page précédente). |
| `limit` | query | integer (int32) | non | Taille de la page, de 1 à 100 ; 50 par défaut. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [InvoicePageDto](#schema-invoicepagedto) (*/*) | Une page de factures. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patientId inexistant ou d'un autre praticien. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : status ou kind INVALID_VALUE ; q OUT_OF_RANGE (moins de 2 ou plus de 100 caractères) ; limit OUT_OF_RANGE (1 à 100) ou INVALID_FORMAT ; cursor INVALID_FORMAT ; overdue, from, patientId INVALID_FORMAT. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/invoices`

**Crée un brouillon de facture**

Session praticien. Brouillon d'un patient du praticien : une ligne par séance de sessionEntryIds, par date (désignation « {prestation retenue} du JJ/MM/AAAA » ou « Séance du JJ/MM/AAAA », prix = tarif de la séance selon G Q87, quantité 1, date et prestation de la séance), puis les lignes données dans leur ordre. Chaque séance passe à l'état invoiced. Destinataire par défaut : le tiers payeur du profil de facturation s'il existe, sinon le patient avec l'adresse de son profil. Date d'émission prévue : aujourd'hui (Europe/Paris) ; échéance et mention de bas de page : celles des réglages. Une séance encore inconnue de la facturation mais close est créée à la demande. Répond la facture créée.

operationId : `createInvoice`

Corps (`application/json`) : [CreateInvoiceRequest](#schema-createinvoicerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [InvoiceDto](#schema-invoicedto) (*/*) | Brouillon créé. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant ou d'un autre praticien. SESSION_NOT_BILLABLE : séance inexistante, ouverte, d'accueil, de contact, d'un autre praticien, ou écartée puis archivée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé, plus de nouveau brouillon (patientId dans le problème). SESSION_ALREADY_INVOICED : séance déjà dans une autre facture, brouillon compris ; sessionEntryId dans le problème. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_REQUIRED : une séance demandée n'a aucun tarif (ni montant fixé, ni tarif du patient, ni prestation) ; sessionEntryId dans le problème. VALIDATION_FAILED avec errors[] : patientId REQUIRED ou INVALID_FORMAT ; sessionEntryIds OUT_OF_RANGE (plus de 200) ou INVALID_FORMAT ; sessionEntryIds[i] INVALID_VALUE (doublon, ou séance d'un autre patient) ; lines OUT_OF_RANGE (plus de 100 lignes libres ou de 200 lignes de séance) ; lines[i].label REQUIRED ou OUT_OF_RANGE (200 caractères) ; lines[i].quantity OUT_OF_RANGE (1 à 999) ou INVALID_FORMAT ; lines[i].unitPrice REQUIRED, OUT_OF_RANGE (-10000000 à 10000000) ou INVALID_FORMAT (nombre décimal, chaîne) ; lines[i].serviceId INVALID_VALUE (prestation inconnue, d'un autre praticien, ou archivée et absente des lignes actuelles du brouillon) ; lines[i].sessionEntryId INVALID_VALUE (séance en double, ou d'un autre patient) ; lines[i].occurredOn INVALID_FORMAT ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/invoices/{id}`

**Lit une facture**

Session praticien. Facture complète : lignes, émetteur, destinataire, montants, historique. Pour un brouillon, l'émetteur reflète les réglages du moment, la TVA est calculée avec eux et nextNumberPreview donne le numéro qu'il recevrait s'il était émis maintenant ; pour un document émis, l'instantané de l'émission.

operationId : `getInvoice`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la facture. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [InvoiceDto](#schema-invoicedto) (*/*) | La facture. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : facture inexistante ou d'un autre praticien. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/invoices/{id}`

**Modifie un brouillon**

Session praticien. Brouillon seulement. Fusion partielle : un champ absent reste inchangé. patientId : tant que le brouillon n'a aucune ligne de séance (le destinataire repasse à celui du nouveau patient, sauf si recipient est donné) ; recipient : null revient au destinataire par défaut ; dueTerm date exige dueOn ; footerNote null l'efface ; lines remplace toutes les lignes (100 lignes libres et 200 lignes de séance au plus) : une ligne de séance retirée rend la séance à facturer (pending), une séance ajoutée passe à invoiced. Montants recalculés. Répond la facture relue.

operationId : `updateInvoice`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la facture. |

Corps (`application/json`) : [UpdateInvoiceRequest](#schema-updateinvoicerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [InvoiceDto](#schema-invoicedto) (*/*) | Brouillon modifié. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : facture inexistante ou d'un autre praticien. PATIENT_NOT_FOUND : nouveau patient inexistant ou d'un autre praticien. SESSION_NOT_BILLABLE : séance inexistante, ouverte, d'accueil, de contact, d'un autre praticien, ou écartée puis archivée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_ISSUED : la facture est émise, annulée, ou c'est un avoir : elle ne se modifie plus et ne se supprime pas. PATIENT_ARCHIVED : nouveau patient archivé. SESSION_ALREADY_INVOICED : séance déjà dans une autre facture, brouillon compris ; sessionEntryId dans le problème. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : patientId REQUIRED, INVALID_FORMAT ou INVALID_VALUE (le brouillon garde des lignes de séance) ; recipient.name REQUIRED ou OUT_OF_RANGE ; recipient.addressLines OUT_OF_RANGE ; issueDate REQUIRED ou INVALID_FORMAT ; dueTerm REQUIRED ou INVALID_VALUE ; dueOn REQUIRED (échéance date), OUT_OF_RANGE (avant la date d'émission), INVALID_VALUE (hors échéance date) ou INVALID_FORMAT ; footerNote OUT_OF_RANGE (500 caractères) ; lines REQUIRED (null) ; lines OUT_OF_RANGE (plus de 100 lignes libres ou de 200 lignes de séance) ; lines[i].label REQUIRED ou OUT_OF_RANGE (200 caractères) ; lines[i].quantity OUT_OF_RANGE (1 à 999) ou INVALID_FORMAT ; lines[i].unitPrice REQUIRED, OUT_OF_RANGE (-10000000 à 10000000) ou INVALID_FORMAT (nombre décimal, chaîne) ; lines[i].serviceId INVALID_VALUE (prestation inconnue, d'un autre praticien, ou archivée et absente des lignes actuelles du brouillon) ; lines[i].sessionEntryId INVALID_VALUE (séance en double, ou d'un autre patient) ; lines[i].occurredOn INVALID_FORMAT ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/invoices/{id}`

**Supprime un brouillon**

Session praticien. Brouillon seulement : suppression physique (E9), avec ses lignes et son historique ; ses séances reviennent à facturer (pending).

operationId : `deleteInvoice`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la facture. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Brouillon supprimé. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : facture inexistante ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_ISSUED : la facture est émise, annulée, ou c'est un avoir : elle ne se modifie plus et ne se supprime pas. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/invoices/{id}/credit-notes`

**Émet un avoir sur une facture**

Session praticien. Avoir émis d'emblée (pas de brouillon d'avoir), en une transaction : numéro attribué dans la suite des avoirs du praticien et de l'année du jour (Europe/Paris), à condition que expectedNumber soit encore le suivant ; date d'émission aujourd'hui ; destinataire de la facture ; émetteur du moment avec la TVA de la facture ; une ligne par ligne annulée (même désignation, date, quantité ; prix unitaire et montant opposés, donc négatifs pour une séance) ; total négatif ; refundDue = ce que l'avoir dépasse du reste dû de la facture (à rembourser par POST /api/invoices/{avoir}/payments). Portée full : toutes les lignes encore non créditées ; lines : les lignes de lineIds, entières. Sur la facture d'origine, seuls credited, le statut (void quand plus aucune ligne ne reste) et updatedAt changent ; historique credit_note_issued (et voided) ; les séances des lignes annulées reviennent à facturer. Le PDF est rendu une fois, maintenant, et rangé chiffré. Un paiement de la facture ne s'annule plus ensuite (409 PAYMENT_NOT_CANCELLABLE). Répond l'avoir (forme Invoice, kind credit_note, status issued).

operationId : `createCreditNote`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la facture à annuler. |

Corps (`application/json`) : [CreateCreditNoteRequest](#schema-createcreditnoterequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [InvoiceDto](#schema-invoicedto) (*/*) | Avoir émis. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : facture inexistante ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_ISSUED : la facture est un brouillon. CREDIT_NOTE_NOT_CREDITABLE : le document est un avoir. INVOICE_VOID : la facture est déjà annulée par un avoir. LINE_ALREADY_CREDITED : une ligne demandée est déjà annulée (lineId dans le problème). CREDIT_NOTE_NUMBER_CHANGED : expectedNumber n'est plus le suivant (nextNumber dans le problème) ; rien n'est émis. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : scope REQUIRED ou INVALID_VALUE ; lineIds REQUIRED (portée lines sans lineIds), OUT_OF_RANGE (vide, ou plus de 300), INVALID_VALUE (portée full avec des lignes, ou avoir partiel dont le sous-total n'est pas positif ou qui dépasserait le total de la facture) ; lineIds[i] INVALID_VALUE (doublon, ou ligne d'une autre facture), REQUIRED ou INVALID_FORMAT ; reasonCode REQUIRED ou INVALID_VALUE ; reasonText REASON_TEXT_REQUIRED (motif other sans texte) ou OUT_OF_RANGE (300) ; expectedNumber REQUIRED ou OUT_OF_RANGE (30) ; UNKNOWN_FIELD. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |
| 500 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PDF_UNAVAILABLE : le PDF de l'avoir n'a pas pu être produit ; rien n'est émis. |

### `POST /api/invoices/{id}/duplicate`

**Duplique une facture**

Session praticien. Nouveau brouillon du même patient avec les mêmes lignes (désignation, date, prestation, quantité, prix unitaire) mais sans leurs séances : aucune séance ne change d'état. Destinataire par défaut, date du jour, échéance et mention des réglages, montants recalculés ; historique draft_created avec duplicateOf. La facture d'origine, brouillon, émise ou annulée, ne change pas. Répond le brouillon créé.

operationId : `duplicateInvoice`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la facture à copier. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [InvoiceDto](#schema-invoicedto) (*/*) | Brouillon créé. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : facture inexistante ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé, plus de nouveau brouillon (patientId dans le problème). CREDIT_NOTE_NOT_DUPLICABLE : un avoir ne se duplique pas. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/invoices/{id}/issue`

**Émet un brouillon**

Session praticien. Émission d'un brouillon, en une transaction : numéro attribué dans la suite du praticien et de l'année de la date d'émission (préfixe-année-0001, continue, sans trou), à condition que expectedNumber soit encore le suivant ; statut issued ; échéance calculée (à réception : la date d'émission ; 15 ou 30 jours ; ou la date choisie) ; émetteur (réglages du moment) et destinataire figés ; montants figés ; historique issued. La date d'émission est celle du brouillon : passée permise, future refusée, et jamais antérieure à la dernière facture émise de la même suite. alreadyPaid enregistre dans la même transaction un paiement du total (historique payment_recorded). Le PDF est rendu une fois, maintenant, et rangé chiffré : si le rendu échoue, rien n'est émis. Les séances restent facturées. Répond la facture émise.

operationId : `issueInvoice`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du brouillon. |

Corps (`application/json`) : [IssueInvoiceRequest](#schema-issueinvoicerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [InvoiceDto](#schema-invoicedto) (*/*) | Facture émise. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : facture inexistante ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NUMBER_CHANGED : expectedNumber n'est plus le suivant (une autre facture vient d'être émise) ; nextNumber dans le problème ; rien n'est émis. INVOICE_ISSUED : la facture est émise, annulée, ou c'est un avoir : elle ne se modifie plus et ne se supprime pas. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | BILLING_SETTINGS_INCOMPLETE avec errors[] (siret, addressLines, service ; code REQUIRED) : réglages incomplets, comme missing des réglages. EMPTY_INVOICE : aucune ligne, ou sous-total nul ou négatif. RATE_REQUIRED : une ligne de séance sans prix positif (sessionEntryId dans le problème). VALIDATION_FAILED avec errors[] : expectedNumber REQUIRED ou OUT_OF_RANGE ; issueDate OUT_OF_RANGE (date future) ou INVALID_VALUE (antérieure à la dernière facture émise de la même année) ; recipient.name REQUIRED ; alreadyPaid.mode REQUIRED, INVALID_VALUE ou MODE_NOT_ACCEPTED (absent des modes acceptés, other toujours accepté) ; alreadyPaid.receivedOn REQUIRED, INVALID_FORMAT ou OUT_OF_RANGE (date future) ; alreadyPaid.reference OUT_OF_RANGE ; UNKNOWN_FIELD. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |
| 500 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PDF_UNAVAILABLE : le PDF n'a pas pu être produit ; rien n'est émis. |

### `GET /api/invoices/{id}/pdf`

**Télécharge le PDF d'une facture**

Session praticien. application/pdf, A4, en français. Brouillon : rendu à la demande avec le filigrane « Brouillon » et les réglages du moment ; fichier facture-brouillon.pdf. Facture émise ou avoir : le fichier rangé à l'émission, tel quel (il ne change pas si les réglages changent) ; fichier {numéro}.pdf. variant=receipted : facture acquittée rendue à la demande (titre « Facture acquittée », tampon « Acquittée », paiements), pour une facture entièrement réglée ; fichier {numéro}-acquittee.pdf.

operationId : `invoicePdf`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la facture. |
| `variant` | query | `receipted` | non | receipted : facture acquittée. Absent : le document lui-même. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | string (binary) (application/pdf) | Le PDF, en pièce jointe (Content-Disposition). |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : facture inexistante ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_PAID : variant=receipted sur un brouillon, un avoir, une facture annulée ou pas entièrement réglée. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : variant INVALID_VALUE. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |
| 500 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PDF_UNAVAILABLE : le PDF n'a pas pu être produit ou relu. |

### `POST /api/invoices/{id}/send`

**Envoie une facture ou un avoir par e-mail**

Session praticien. Envoi immédiat (synchrone) par le serveur d'envoi de l'application : expéditeur technique de PsyMate, nom affiché « {praticien} via PsyMate », Reply-To = e-mail affiché des réglages (sinon celui du compte ; aucun Reply-To s'il n'y en a pas), objet et message tels que validés par le praticien, en texte brut, variables {numéro}, {montant}, {reste dû}, {échéance} remplacées (montants en euros à virgule, échéance JJ/MM/AAAA ; pour un avoir, montant négatif et reste dû 0), le PDF rangé à l'émission en pièce jointe ({numéro}.pdf), et rien d'autre. Une facture émise ou annulée et un avoir s'envoient ; un brouillon non. 30 envois par heure et par praticien au plus (chaque tentative compte). L'envoi réussi est inscrit dans l'historique (sent, avec l'adresse et le modèle). 202 sans corps.

operationId : `sendInvoice`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la facture ou de l'avoir. |

Corps (`application/json`) : [SendInvoiceRequest](#schema-sendinvoicerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 202 | — | E-mail remis au serveur d'envoi. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_NOT_APPROVED : le dossier professionnel du compte n'est pas validé ; rien n'est envoyé (le PDF reste téléchargeable). EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : document inexistant ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_ISSUED : un brouillon ne s'envoie pas. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : to EMAIL_INVALID (absente, mal formée, plusieurs adresses, plus de 320 caractères) ; subject REQUIRED, OUT_OF_RANGE (200) ou INVALID_VALUE (saut de ligne) ; body REQUIRED ou OUT_OF_RANGE (5000) ; template REQUIRED ou INVALID_VALUE ; UNKNOWN_FIELD. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TOO_MANY_EMAILS : 30 envois dans l'heure ; en-tête Retry-After et retryAfterSeconds (secondes). Rien n'est envoyé. RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |
| 500 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PDF_UNAVAILABLE : le PDF rangé du document est illisible ; rien n'est envoyé. |
| 503 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_SENT : le serveur d'envoi a refusé le message ou ne répond pas ; rien n'est inscrit dans l'historique. |

### `POST /api/invoices/batch`

**Crée des brouillons par lot**

Session praticien. De 1 à 200 séances : un brouillon par patient, avec les mêmes lignes de séance que la création d'un brouillon. Tout ou rien : à la première erreur, aucun brouillon n'est créé et aucune séance ne change d'état. Répond les brouillons, dans l'ordre où chaque patient apparaît la première fois.

operationId : `createInvoiceBatch`

Corps (`application/json`) : [CreateInvoiceBatchRequest](#schema-createinvoicebatchrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [InvoiceBatchDto](#schema-invoicebatchdto) (*/*) | Brouillons créés. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_NOT_BILLABLE : séance inexistante, ouverte, d'accueil, de contact, d'un autre praticien, ou écartée puis archivée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : le patient d'une séance est archivé (patientId dans le problème). SESSION_ALREADY_INVOICED : séance déjà dans une autre facture, brouillon compris ; sessionEntryId dans le problème. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_REQUIRED : une séance n'a aucun tarif ; sessionEntryId dans le problème. VALIDATION_FAILED avec errors[] : sessionEntryIds REQUIRED (absent), OUT_OF_RANGE (vide ou plus de 200) ou INVALID_FORMAT ; sessionEntryIds[i] INVALID_VALUE (doublon) ; UNKNOWN_FIELD. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/invoices/by-number/{number}`

**Lit une facture par son numéro**

Session praticien. Même réponse que la lecture par identifiant, pour une facture ou un avoir émis du praticien (numéro exact, casse comprise).

operationId : `getInvoiceByNumber`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `number` | path | string | oui | Numéro de la facture ou de l'avoir. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [InvoiceDto](#schema-invoicedto) (*/*) | La facture. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : numéro inconnu ou d'un autre praticien. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-facturation-paiements"></a>Facturation : paiements

### `POST /api/invoices/{id}/payments`

**Enregistre un paiement**

Session praticien. Facture émise : paiement reçu (kind payment), au plus le reste dû ; le statut devient partial ou paid. Avoir dont le remboursement dû est positif : remboursement versé (kind refund), au plus le remboursement encore dû. Le reste dû (paid) est tenu dans la même transaction, sous verrou de la facture ; historique payment_recorded (identifiant et mode, sans montant). Répond le paiement créé.

operationId : `recordPayment`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la facture ou de l'avoir. |

Corps (`application/json`) : [RecordPaymentRequest](#schema-recordpaymentrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [BillingPaymentDto](#schema-billingpaymentdto) (*/*) | Paiement enregistré. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_FOUND : facture inexistante ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVOICE_NOT_PAYABLE : brouillon, facture annulée, ou avoir sans remboursement dû. AMOUNT_EXCEEDS_BALANCE : montant au-delà du reste dû (balanceDue dans le problème, en centimes) ou, pour un avoir, du remboursement encore dû (refundDue). |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : amount REQUIRED, OUT_OF_RANGE (pas strictement positif, ou au-delà d'un entier 32 bits) ou INVALID_FORMAT (décimal, chaîne) ; mode REQUIRED, INVALID_VALUE ou MODE_NOT_ACCEPTED (paiement dont le mode est absent des modes acceptés ; other toujours accepté) ; receivedOn REQUIRED, INVALID_FORMAT ou OUT_OF_RANGE (date future) ; reference OUT_OF_RANGE (120 caractères) ; note OUT_OF_RANGE (500 caractères) ; UNKNOWN_FIELD. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/payments`

**Journal des encaissements**

Session praticien. Paiements et remboursements reçus de from à to inclus (date de réception ; chaque borne facultative), d'un seul mode si mode est donné, annulés compris (cancelledAt) : date de réception décroissante, puis identifiant décroissant ; pagination par curseur. totals porte sur toute la période et le mode demandés, pas sur la page : paiements annulés exclus, remboursements déduits.

operationId : `listPayments`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `from` | query | string (date) | non | Première date de réception incluse (AAAA-MM-JJ). |
| `to` | query | string (date) | non | Dernière date de réception incluse (AAAA-MM-JJ). |
| `mode` | query | `transfer` \| `cheque` \| `cash` \| `card` \| `other` | non | Un seul mode : transfer, cheque, cash, card ou other. |
| `cursor` | query | string | non | Curseur opaque (nextCursor de la page précédente). |
| `limit` | query | integer (int32) | non | Taille de la page, de 1 à 100 ; 50 par défaut. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PaymentPageDto](#schema-paymentpagedto) (*/*) | Une page du journal et ses totaux. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : from, to INVALID_FORMAT ; to OUT_OF_RANGE (avant from) ; mode INVALID_VALUE ; limit OUT_OF_RANGE (1 à 100) ou INVALID_FORMAT ; cursor INVALID_FORMAT. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/payments/{id}/cancel`

**Annule un paiement**

Session praticien. Pose cancelledAt ; la ligne reste (aucun paiement n'est supprimé) ; le reste dû de la facture (ou le remboursement dû de l'avoir) revient ; historique payment_cancelled. Idempotent : un paiement déjà annulé est répondu tel quel. Un paiement (kind payment) d'une facture qui porte un avoir émis ne s'annule plus ; un remboursement s'annule toujours. Répond le paiement annulé.

operationId : `cancelPayment`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du paiement. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillingPaymentDto](#schema-billingpaymentdto) (*/*) | Paiement annulé. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PAYMENT_NOT_FOUND : paiement inexistant ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PAYMENT_NOT_CANCELLABLE : paiement d'une facture qui porte un avoir émis (le remboursement dû de l'avoir en tient compte) ; rien ne change. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/payments/{id}/receipt`

**Télécharge le reçu d'un paiement**

Session praticien. application/pdf, A4, en français, rendu à la demande (jamais rangé) : émetteur de la facture, destinataire, date, mode, référence, montant, total de la facture et reste à régler à ce jour ; pour un remboursement, le numéro de l'avoir. Un paiement annulé garde son reçu, marqué « Annulé ». La note n'y figure pas. Fichier recu-{numéro}-{date}.pdf.

operationId : `paymentReceipt`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du paiement. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | string (binary) (application/pdf) | Le PDF, en pièce jointe (Content-Disposition). |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PAYMENT_NOT_FOUND : paiement inexistant ou d'un autre praticien. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |
| 500 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PDF_UNAVAILABLE : le PDF n'a pas pu être produit. |

### `GET /api/payments/export`

**Exporte le journal des encaissements**

Session praticien. Téléchargement direct (Content-Disposition), en français, des paiements et remboursements non annulés reçus de from à to inclus (un an au plus), du plus ancien au plus récent. Colonnes : date (JJ/MM/AAAA), numéro de la facture ou de l'avoir, mode, référence, montant ; le nom complet du patient (après le numéro) seulement avec identity=full_name : par défaut, aucun nom. CSV : UTF-8 avec marque d'ordre des octets, séparateur point-virgule, fins de ligne CRLF, montants en euros à virgule (60,00 ; négatifs pour un remboursement). PDF : A4, mêmes colonnes, totaux de la période par mode. Fichier encaissements-{from}-{to}.csv ou .pdf.

operationId : `exportPayments`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `from` | query | string (date) | non | Première date de réception incluse (AAAA-MM-JJ). Obligatoire. |
| `to` | query | string (date) | non | Dernière date de réception incluse (AAAA-MM-JJ), moins d'un an après from. Obligatoire. |
| `format` | query | `csv` \| `pdf` | non | csv (par défaut) ou pdf. |
| `identity` | query | `document_number` \| `full_name` | non | document_number (par défaut) : aucun nom ; full_name : nom complet du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | string (binary) (application/pdf) | Le fichier, en pièce jointe (Content-Disposition). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : from, to REQUIRED ou INVALID_FORMAT ; to OUT_OF_RANGE (avant from, ou un an ou plus après from) ; format INVALID_VALUE (csv ou pdf) ; identity INVALID_VALUE (document_number ou full_name). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |
| 500 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PDF_UNAVAILABLE : le PDF n'a pas pu être produit. |

## <a id="tag-facturation-prestations"></a>Facturation : prestations

### `GET /api/me/billing-services`

**Prestations du praticien**

Session praticien. Prestations non archivées du praticien courant : la prestation par défaut d'abord, puis par libellé. Prix en centimes d'euro entiers.

operationId : `listServices`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillingServicesDto](#schema-billingservicesdto) (*/*) | Prestations. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/billing-services`

**Crée une prestation**

Session praticien. Le praticien et le cabinet viennent de la session. La première prestation créée devient la prestation par défaut, quel que soit isDefault ; avec isDefault = true, la nouvelle prestation devient la prestation par défaut et retire le défaut de l'autre. 50 prestations non archivées au plus. price est un entier en centimes d'euro (6000 = 60,00 €) : un nombre décimal ou une chaîne est refusé (INVALID_FORMAT). Tout champ autre que label, durationMin, price et isDefault est refusé (UNKNOWN_FIELD).

operationId : `createService`

Corps (`application/json`) : [CreateBillingServiceRequest](#schema-createbillingservicerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [BillingServiceDto](#schema-billingservicedto) (*/*) | Prestation créée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON absent ou illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SERVICE_LIMIT_REACHED : le praticien a déjà 50 prestations non archivées ; VALIDATION_FAILED avec errors[] : label REQUIRED ou OUT_OF_RANGE (plus de 120 caractères) ; price REQUIRED, OUT_OF_RANGE (zéro, négatif ou au-delà d'un entier 32 bits) ou INVALID_FORMAT (nombre décimal, chaîne) ; durationMin OUT_OF_RANGE (hors 1 à 600) ou INVALID_FORMAT ; isDefault INVALID_FORMAT (pas un booléen) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/me/billing-services/{id}`

**Modifie une prestation**

Session praticien. Fusion partielle : label, price et isDefault absents ou null restent inchangés ; durationMin à null efface la durée. isDefault = true fait de cette prestation la prestation par défaut et retire le défaut de l'autre ; isDefault = false sur la prestation par défaut est refusé (il faut en désigner une autre). La prestation d'un autre praticien, ou archivée, répond 404. Tout champ autre que label, durationMin, price et isDefault est refusé (UNKNOWN_FIELD).

operationId : `updateService`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la prestation. |

Corps (`application/json`) : [UpdateBillingServiceRequest](#schema-updatebillingservicerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillingServiceDto](#schema-billingservicedto) (*/*) | Prestation modifiée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SERVICE_NOT_FOUND : prestation inexistante, archivée ou d'un autre praticien. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : label REQUIRED (vide) ou OUT_OF_RANGE (plus de 120 caractères) ; price OUT_OF_RANGE (zéro, négatif ou au-delà d'un entier 32 bits) ou INVALID_FORMAT (nombre décimal, chaîne) ; durationMin OUT_OF_RANGE (hors 1 à 600) ou INVALID_FORMAT ; isDefault INVALID_VALUE (false sur la prestation par défaut) ou INVALID_FORMAT ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/me/billing-services/{id}`

**Archive une prestation**

Session praticien. La prestation est archivée, jamais supprimée : elle disparaît de la liste. Idempotent : une prestation déjà archivée répond 204. La prestation par défaut ne s'archive pas tant qu'il reste d'autres prestations (409) ; seule, elle s'archive. La prestation d'un autre praticien répond 404.

operationId : `archiveService`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la prestation. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Prestation archivée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SERVICE_NOT_FOUND : prestation inexistante ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SERVICE_IS_DEFAULT : prestation par défaut alors que d'autres prestations restent ; en désigner une autre par défaut d'abord. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-facturation-profil-du-patient"></a>Facturation : profil du patient

### `GET /api/patients/{id}/billing-profile`

**Profil de facturation d'un patient**

Session praticien, propriétaire du patient. Tous les champs sont null tant que rien n'est enregistré. Lisible aussi pour un patient archivé. Le patient d'un autre praticien répond 404.

operationId : `getBillingProfile`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillingProfileDto](#schema-billingprofiledto) (*/*) | Profil de facturation. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant ou d'un autre praticien. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PUT /api/patients/{id}/billing-profile`

**Remplace le profil de facturation d'un patient**

Session praticien, propriétaire du patient. Remplace tout le profil : un champ absent, null ou vide est effacé. rate est un entier en centimes d'euro (5500 = 55,00 €) : un nombre décimal ou une chaîne est refusé (INVALID_FORMAT). Refusé pour un patient archivé (409). Tout champ autre que rate, addressLines, thirdPartyName et thirdPartyAddress est refusé (UNKNOWN_FIELD). Répond le profil enregistré.

operationId : `putBillingProfile`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : [BillingProfileRequest](#schema-billingprofilerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillingProfileDto](#schema-billingprofiledto) (*/*) | Profil enregistré. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : le patient est archivé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : rate OUT_OF_RANGE (zéro, négatif ou au-delà d'un entier 32 bits) ou INVALID_FORMAT (nombre décimal, chaîne) ; addressLines, thirdPartyAddress OUT_OF_RANGE (plus de 300 caractères) ; thirdPartyName OUT_OF_RANGE (plus de 200 caractères) ; INVALID_FORMAT (texte attendu) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-facturation-reglages"></a>Facturation : réglages

### `GET /api/me/billing-settings`

**Réglages de facturation**

Session praticien. Les réglages existent toujours : sans réglages enregistrés, valeurs par défaut (régime health_exempt, préfixes F et AV, échéance on_receipt, modes transfer, cheque, cash), adresse et e-mail proposés depuis le dossier professionnel tant qu'ils ne sont pas enregistrés. identity est en lecture seule. vat.mention est fournie par l'application, en français quelle que soit la langue servie. numbering.next* sont les prochains numéros de l'année en cours (Europe/Paris) ; numbering.locked est vrai dès qu'un numéro a été attribué. missing liste ce qui empêche d'émettre une facture (siret, addressLines, service). L'IBAN n'est jamais renvoyé : payment.ibanLast4 seulement.

operationId : `getBillingSettings`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillingSettingsDto](#schema-billingsettingsdto) (*/*) | Réglages de facturation. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PUT /api/me/billing-settings`

**Remplace les réglages de facturation**

Session praticien. Remplace tous les champs modifiables : un texte absent, null ou vide est effacé ; un bloc absent ou null (vat, numbering, payment, emailTemplates) prend ses valeurs par défaut. Les règles de champ sont toutes rapportées ensemble (422). Les préfixes ne changent plus dès qu'un numéro a été attribué (409). Les champs en lecture seule de la réponse et tout autre champ sont refusés (UNKNOWN_FIELD). Répond les réglages enregistrés.

operationId : `putBillingSettings`

Corps (`application/json`) : [BillingSettingsRequest](#schema-billingsettingsrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillingSettingsDto](#schema-billingsettingsdto) (*/*) | Réglages enregistrés. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON absent ou illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | NUMBERING_LOCKED : un préfixe change alors qu'un numéro de facture ou d'avoir a déjà été attribué. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : siret SIRET_INVALID (pas 14 chiffres, ou clé de Luhn fausse) ; vat.rateBp VAT_RATE_REQUIRED (régime liable sans taux) ou OUT_OF_RANGE (hors 0 à 10000) ; vat.vatNumber VAT_NUMBER_REQUIRED (régime liable sans numéro), OUT_OF_RANGE ou INVALID_VALUE ; vat.regime, payment.dueTerm, payment.acceptedModes (vide ou mode inconnu), numbering.invoicePrefix, numbering.creditNotePrefix (caractère refusé, ou égal au préfixe des factures), displayEmail, displayPhone, emailTemplates.*.subject (saut de ligne) INVALID_VALUE ; OUT_OF_RANGE (texte trop long) ; INVALID_FORMAT (type JSON) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PUT /api/me/billing-settings/iban`

**Enregistre l'IBAN**

Session praticien. Exige le mot de passe actuel du compte. L'IBAN est normalisé (espaces retirés, majuscules), contrôlé (format et clé mod 97), puis rangé chiffré hors de la base ; seuls ses quatre derniers caractères sont gardés (payment.ibanLast4 des réglages). Il n'est jamais renvoyé. Remplace l'IBAN précédent. Après cinq mots de passe faux en quinze minutes, 429 sans vérifier le mot de passe. Tout champ autre que iban et currentPassword est refusé (UNKNOWN_FIELD).

operationId : `putIban`

Corps (`application/json`) : [BillingIbanRequest](#schema-billingibanrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | IBAN enregistré. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON absent ou illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PASSWORD_INVALID : le mot de passe ne correspond pas au compte. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : iban IBAN_INVALID (format ou clé mod 97) ou REQUIRED ; currentPassword REQUIRED ou OUT_OF_RANGE ; INVALID_FORMAT ; UNKNOWN_FIELD. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TOO_MANY_ATTEMPTS : cinq mots de passe faux en quinze minutes (PUT et DELETE de l'IBAN confondus) ; le mot de passe n'est plus vérifié jusqu'à la sortie du plus ancien échec de la fenêtre. En-tête Retry-After et champ retryAfterSeconds en secondes. RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/me/billing-settings/iban`

**Efface l'IBAN**

Session praticien. Exige le mot de passe actuel du compte, dans le corps. L'IBAN rangé est effacé et payment.ibanLast4 passe à null. Idempotent : sans IBAN, 204. Même plafond d'essais du mot de passe que le PUT (429). Tout champ autre que currentPassword est refusé (UNKNOWN_FIELD).

operationId : `deleteIban`

Corps (`application/json`) : [BillingIbanDeleteRequest](#schema-billingibandeleterequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | IBAN effacé. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON absent ou illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PASSWORD_INVALID : le mot de passe ne correspond pas au compte. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : currentPassword REQUIRED ou OUT_OF_RANGE ; INVALID_FORMAT ; UNKNOWN_FIELD. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TOO_MANY_ATTEMPTS : cinq mots de passe faux en quinze minutes (PUT et DELETE de l'IBAN confondus) ; le mot de passe n'est plus vérifié jusqu'à la sortie du plus ancien échec de la fenêtre. En-tête Retry-After et champ retryAfterSeconds en secondes. RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-facturation-seances-a-facturer"></a>Facturation : séances à facturer

### `GET /api/billing/billable-sessions`

**Séances à facturer, par patient**

Session praticien. Séances à l'état pending du praticien courant : un groupe par patient, par nom affiché (sans tenir compte de la casse ni des accents), séances par date croissante. Tarif de chaque séance (G Q87) : montant fixé sur la séance, sinon tarif du patient, sinon prix de la prestation retenue (celle de la séance, sinon la prestation par défaut) ; rateSource dit lequel. dismissedCount compte les séances écartées des 90 derniers jours (du patient demandé s'il y en a un). Un patient archivé garde son groupe (patient.archived).

operationId : `listBillableSessions`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `until` | query | string (date) | non | Jour limite inclus (AAAA-MM-JJ) : séances du jour ou d'avant. Absent : sans limite. |
| `patientId` | query | string (uuid) | non | Un seul patient. Absent : tous. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillableSessionsDto](#schema-billablesessionsdto) (*/*) | Séances à facturer. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patientId inexistant ou d'un autre praticien. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : until INVALID_FORMAT (pas une date AAAA-MM-JJ) ; patientId INVALID_FORMAT (pas un UUID). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/billing/billable-sessions/{sessionEntryId}`

**Change le tarif ou la prestation d'une séance**

Session praticien. Fusion partielle de amount et serviceId : un champ absent reste inchangé, null l'efface et rend le tarif calculé (tarif du patient, sinon prix de la prestation retenue). amount est un entier en centimes d'euro strictement positif : un nombre décimal ou une chaîne est refusé (INVALID_FORMAT). serviceId désigne une prestation non archivée du praticien. Tout autre champ est refusé (UNKNOWN_FIELD). Valable aussi pour une séance écartée. Répond la séance avec son tarif retenu. Si la séance est close mais pas encore connue de la facturation (événement de clôture pas encore traité), sa ligne est créée à la demande.

operationId : `updateBillableSession`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `sessionEntryId` | path | string (uuid) | oui | Identifiant de la séance. |

Corps (`application/json`) : [UpdateBillableSessionRequest](#schema-updatebillablesessionrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [BillableSessionDto](#schema-billablesessiondto) (*/*) | Séance modifiée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_NOT_BILLABLE : séance inexistante, ouverte, archivée, d'accueil, de contact, ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_ALREADY_INVOICED : la séance est dans une facture, brouillon compris. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : amount OUT_OF_RANGE (zéro, négatif ou au-delà d'un entier 32 bits) ou INVALID_FORMAT (nombre décimal, chaîne) ; serviceId INVALID_VALUE (prestation archivée, inexistante ou d'un autre praticien) ou INVALID_FORMAT (pas un UUID) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/billing/billable-sessions/{sessionEntryId}/dismiss`

**Ne pas facturer une séance**

Session praticien. La séance passe à l'état dismissed et quitte la liste des séances à facturer ; réversible par /restore. Idempotent : une séance déjà écartée répond 204. Si la séance est close mais pas encore connue de la facturation (événement de clôture pas encore traité), sa ligne est créée à la demande.

operationId : `dismissBillableSession`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `sessionEntryId` | path | string (uuid) | oui | Identifiant de la séance. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Séance écartée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_NOT_BILLABLE : séance inexistante, ouverte, archivée, d'accueil, de contact, ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_ALREADY_INVOICED : la séance est dans une facture, brouillon compris. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/billing/billable-sessions/{sessionEntryId}/restore`

**Remettre une séance à facturer**

Session praticien. La séance écartée revient à l'état pending. Idempotent : une séance déjà à facturer répond 204. Une séance écartée dont la séance a été archivée depuis n'est pas remise (404). Si la séance est close mais pas encore connue de la facturation (événement de clôture pas encore traité), sa ligne est créée à la demande.

operationId : `restoreBillableSession`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `sessionEntryId` | path | string (uuid) | oui | Identifiant de la séance. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Séance remise à facturer. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_NOT_BILLABLE : séance inexistante, ouverte, archivée, d'accueil, de contact, ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_ALREADY_INVOICED : la séance est dans une facture, brouillon compris. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/billing/billable-sessions/dismissed`

**Séances écartées des 90 derniers jours**

Session praticien. Séances marquées « ne pas facturer » (y compris celles écartées par l'archivage de la séance) dont le jour tombe dans les 90 derniers jours (au jour de Europe/Paris), la plus récente d'abord, chacune avec son patient. Mêmes champs qu'une séance à facturer, sans regroupement.

operationId : `listDismissedSessions`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [DismissedSessionsDto](#schema-dismissedsessionsdto) (*/*) | Séances écartées. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-graphe"></a>Graphe

### `GET /api/patients/{id}/graph`

**Rend le graphe de liens autour d'une entrée ou, sans racine, du dossier du patient**

Session praticien propriétaire du patient. Seuls les liens acceptés et les entrées non archivées du patient figurent dans le graphe. Avec root : voisinage de cette entrée à depth sauts ; sans root : les entrées les plus liées du patient, toutes à distance 1. La racine est toujours rendue, même hors de la période from/to. Au-delà de 150 nœuds, les nœuds de degré 1 d'un même type reliés au même voisin sont regroupés en super-nœuds (à développer par POST /api/patients/{id}/graph/expand), puis les nœuds les plus éloignés sont retirés ; truncated vaut alors true. Réponse non paginée.

operationId : `getPatientGraph`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `root` | query | string (uuid) | non | Entrée racine du voisinage. Absent : les entrées les plus liées du patient (150 au plus), toutes à distance 1. |
| `depth` | query | integer (int32) | non | Nombre de sauts depuis la racine, de 1 à 3, défaut 2 (422 OUT_OF_RANGE sinon, même sans root) ; ignoré pour le voisinage quand root est absent. |
| `linkTypes` | query | string[] | non | Codes de types de liens suivis, parmi ceux de GET /api/vocabulary/link-types : liste séparée par des virgules ou paramètre répété. Les types retirés de la saisie (caused_by, follows, part_of) restent admis ici, pour filtrer d'anciens liens. Absent : tous les types, retirés compris. |
| `from` | query | string (date-time) | non | Borne basse incluse sur la date de début (occurred) des nœuds, ISO 8601 UTC. Absent : pas de borne. |
| `to` | query | string (date-time) | non | Borne haute exclue sur la date de début (occurred) des nœuds, ISO 8601 UTC. Absent : pas de borne. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [GraphDto](#schema-graphdto) (*/*) | Graphe : nodes, edges, superNodes et truncated (nodes limité à 150). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant ; ENTRY_NOT_FOUND : la racine root n'existe pas ou appartient à un patient d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_ARCHIVED : la racine root est archivée, errors[] porte le champ root. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message}, une entrée par paramètre fautif ; codes de champ : OUT_OF_RANGE (depth hors de 1 à 3), INVALID_TIME (from postérieur à to), INVALID_VALUE (linkTypes contient un code absent du catalogue) ; DIFFERENT_PATIENT (root : entrée d'un autre patient du même praticien). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/patients/{id}/graph/expand`

**Développe un super-nœud ou une liste d'entrées du graphe**

Session praticien propriétaire du patient. Le corps contient exactement un de superNodeId (identifiant d'un élément de superNodes d'un graphe déjà reçu) et memberIds (1 à 500 identifiants d'entrées vivantes du patient, sans doublon). Rend les membres (à distance 1, avec leur degré dans tout le dossier) et les liens acceptés incidents à au moins l'un d'eux ; superNodes est toujours vide. Un super-nœud se développe sans les filtres du graphe d'origine et au plus 500 membres sont rendus : truncated vaut alors true. Réponse non paginée.

operationId : `expandGraphGroup`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : [ExpandGraphRequest](#schema-expandgraphrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [GraphDto](#schema-graphdto) (*/*) | Membres du groupe et arêtes incidentes (superNodes vide). |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON absent ou illisible sans champ identifiable. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant ; SUPER_NODE_NOT_FOUND : le groupe superNodeId n'existe plus (entrée pivot absente ou archivée, aucun membre vivant du type). |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_VALUE (superNodeId : ni superNodeId ni memberIds, ou les deux ; memberIds : doublon ou élément nul), INVALID_FORMAT (superNodeId qui n'est pas de la forme sn:{uuid}:{type d'entrée} ; memberIds contenant un non-UUID), REQUIRED (memberIds vide), OUT_OF_RANGE (memberIds de plus de 500 éléments), ENTRY_NOT_FOUND (memberIds : une entrée est inexistante, archivée ou d'un autre patient). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-liens"></a>Liens

### `GET /api/entries/{id}/links`

**Liste les liens acceptés d'une entrée**

Session praticien propriétaire du patient de l'entrée. Rend les liens acceptés dont l'entrée est source ou cible, du plus ancien au plus récent (createdAt, puis id), chacun avec label et sentence vus depuis cette entrée (verbe inverse quand elle est la cible d'un lien dirigé), dans la langue Accept-Language (fr par défaut). Les liens remplacés ou supprimés n'y figurent pas. Liste complète, non paginée, vide si l'entrée n'a pas de lien.

operationId : `listEntryLinks`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de l'entrée dont on liste les liens. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [LinkDto](#schema-linkdto)[] (*/*) | Liens acceptés de l'entrée (tableau, éventuellement vide). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : l'entrée appartient à un patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_NOT_FOUND : entrée inexistante. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/entries/{id}/links`

**Pose un lien manuel entre l'entrée ouverte et une autre entrée du même patient**

Session praticien propriétaire du patient des deux entrées. Le lien est créé avec la provenance manual et le statut accepted (non modifiables). direction (outgoing par défaut) place l'entrée de l'URL comme source (outgoing) ou comme cible (incoming) ; la réponse est le lien vu depuis cette entrée (label et sentence dans la langue Accept-Language, fr par défaut). Les deux entrées doivent être du même patient et non archivées, et le type autorisé pour le couple (type source, type cible) par le catalogue GET /api/vocabulary/link-types. Un lien actif identique (mêmes extrémités et même type, sens indifférent pour un type symétrique) est refusé. Limite : rationale 500 caractères au plus. Réponse 201 avec Location.

operationId : `createLink`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de l'entrée ouverte, dont le lien est vu. |

Corps (`application/json`) : [CreateLinkRequest](#schema-createlinkrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [LinkDto](#schema-linkdto) (*/*) | Lien créé ; en-tête Location = /api/links/{id}. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON illisible sans champ identifiable. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : une des deux entrées appartient à un patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_NOT_FOUND : l'entrée de l'URL ou la cible targetId n'existe pas. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | LINK_EXISTS : un lien actif identique existe déjà, existingLinkId donne son identifiant ; ENTRY_ARCHIVED : une extrémité est archivée, errors[] porte le champ sourceId ou targetId. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : REQUIRED (targetId, linkType), INVALID_VALUE (direction autre que incoming ou outgoing), OUT_OF_RANGE (rationale de plus de 500 caractères), INVALID_FORMAT (targetId qui n'est pas un UUID) ; SELF_LINK (targetId : même entrée que celle de l'URL) ; DIFFERENT_PATIENT (targetId : entrée d'un autre patient) ; UNKNOWN_LINK_TYPE (linkType absent du catalogue ou retiré de la saisie : caused_by, follows, part_of) ; LINK_TYPE_NOT_ALLOWED (linkType interdit pour ce couple de types d'entrées : allowedLinkTypes[] {code, label} liste les types possibles, vide si aucun). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/links/{id}`

**Change le type d'un lien en le remplaçant par un nouveau lien**

Session praticien propriétaire du patient du lien. Le lien doit être actif (409 LINK_NOT_ACTIVE sinon) et ses entrées non archivées. Un nouveau lien manual accepted est créé avec les mêmes extrémités et la même justification, l'ancien passe superseded (jamais effacé) : la réponse est le nouveau lien, avec un nouvel identifiant, vu depuis sa source. Les règles de matrice des types et de doublon sont celles de la création ; reposer le type actuel donne 409 LINK_EXISTS.

operationId : `changeLinkType`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du lien à remplacer. |

Corps (`application/json`) : [ChangeLinkTypeRequest](#schema-changelinktyperequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [LinkDto](#schema-linkdto) (*/*) | Nouveau lien créé en remplacement de l'ancien. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON illisible sans champ identifiable. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : le lien appartient à un patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | LINK_NOT_FOUND : lien inexistant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | LINK_NOT_ACTIVE : le lien est déjà remplacé ou supprimé ; LINK_EXISTS : un lien actif de ce type existe déjà entre les mêmes entrées (y compris le type actuel), existingLinkId donne son identifiant ; ENTRY_ARCHIVED : une extrémité est archivée, errors[] porte le champ sourceId ou targetId. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : REQUIRED (linkType) ; UNKNOWN_LINK_TYPE (linkType absent du catalogue ou retiré de la saisie : caused_by, follows, part_of) ; LINK_TYPE_NOT_ALLOWED (linkType interdit pour ce couple de types d'entrées : allowedLinkTypes[] {code, label} liste les types possibles, vide si aucun). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/links/{id}`

**Supprime un lien sans l'effacer**

Session praticien propriétaire du patient du lien. Le lien passe superseded (jamais supprimé physiquement) et ses deux entrées perdent un lien dans linkCount. Idempotent : supprimer un lien déjà remplacé ou supprimé renvoie aussi 204, sans effet.

operationId : `removeLink`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du lien à supprimer. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Lien supprimé (ou déjà inactif). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : le lien appartient à un patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | LINK_NOT_FOUND : lien inexistant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-patients"></a>Patients

### `GET /api/patients`

**Liste les patients du praticien connecté**

Session praticien ; ne renvoie que les patients de son cabinet. Par défaut les patients actifs ; archived=true renvoie uniquement les patients archivés. Le filtre q porte sur le nom affiché (insensible à la casse et aux accents), tag filtre sur un tag du praticien (un tag inconnu donne une liste vide). Pagination par curseur opaque : limit 50 par défaut, ramené à 1..200 ; nextCursor est null sur la dernière page.

operationId : `listPatients`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `q` | query | string | non | Filtre « contient » sur le nom affiché, insensible à la casse et aux accents ; les espaces multiples sont réduits. Vide ou absent : pas de filtre. |
| `archived` | query | boolean | non | false (défaut) : patients actifs seulement ; true : patients archivés seulement. |
| `tag` | query | string | non | Libellé d'un tag du praticien ; ne renvoie que les patients qui le portent. Un libellé qui ne correspond à aucun tag donne une liste vide. |
| `sort` | query | `name` \| `created` \| `updated` | non | Ordre de tri : name (défaut, alphabétique sans accent ni casse), created (création décroissante) ou updated (dernière modification décroissante). |
| `cursor` | query | string | non | Curseur opaque lu dans nextCursor de la page précédente ; absent pour la première page. |
| `limit` | query | integer (int32) | non | Nombre maximal de patients par page : 50 par défaut ; une valeur hors de 1..200 est ramenée à la borne. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientPage](#schema-patientpage) (*/*) | Page de patients. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : paramètre invalide, errors[] {field, code, message} avec field = sort (INVALID_VALUE : valeur autre que name, created, updated) ou cursor (INVALID_FORMAT : curseur illisible). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/patients`

**Crée un patient dans le cabinet du praticien**

Session praticien ; le patient appartient au praticien connecté. Seul displayName est obligatoire. Des drapeaux (un par nature) et des tags existants peuvent être posés dès la création ; la fiche démarre à la version 1. La création est atomique : en cas d'erreur rien n'est enregistré. Réponse 201 avec la fiche complète.

operationId : `createPatient`

Corps (`application/json`) : [CreatePatientRequest](#schema-createpatientrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [PatientDto](#schema-patientdto) (*/*) | Patient créé ; corps = fiche complète. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | FLAG_ALREADY_ACTIVE : la même nature de drapeau est présente deux fois. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, code, message} avec field = displayName (REQUIRED si absent ou vide, TOO_LONG au-delà de 120 caractères), firstName et lastName (TOO_LONG au-delà de 120 caractères), birthDate (INVALID_DATE : future ou de plus de 120 ans ; INVALID_FORMAT : date illisible), pronoun (INVALID_VALUE : hors elle, il, iel, neutre, casse tolérée et enregistrée en minuscules), flags[i].kind (REQUIRED si absente, INVALID_VALUE si inconnue), flags[i].reason (REQUIRED pour watch), tags[i] (REQUIRED si libellé vide) ; TAG_IS_EMOTION : un libellé de tags correspond à une émotion (même code dans errors[0]) ; TAG_UNKNOWN : un libellé de tags n'existe pas encore (créer le tag d'abord ; même code dans errors[0]). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/patients/{id}`

**Lit la fiche d'un patient**

Session praticien propriétaire du patient. Fonctionne aussi pour un patient archivé (archivedAt renseigné). Renvoie la fiche avec ses drapeaux actifs et ses tags.

operationId : `getPatient`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientDto](#schema-patientdto) (*/*) | Fiche du patient. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien (ou d'un autre cabinet). EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/patients/{id}`

**Modifie la fiche d'un patient en créant une version**

Session praticien propriétaire du patient, patient actif (409 PATIENT_ARCHIVED sinon). Mise à jour partielle : seules les clés présentes du corps sont modifiées ; une valeur null ou vide efface un champ texte (sauf displayName, obligatoire : 422) ; birthDate s'efface avec null (une chaîne vide est refusée en 422). context et followUp sont fusionnés clé à clé (une clé à null est retirée ; l'objet entier à null le vide). Chaque appel réussi incrémente currentVersion et archive un instantané (GET /versions) ; reason, facultatif, est le motif conservé dans la version.

operationId : `patchPatient`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : object

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientDto](#schema-patientdto) (*/*) | Fiche modifiée ; corps = fiche complète. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé, restaurer d'abord. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, code, message} avec field = nom de la clé inconnue ou non modifiable (UNKNOWN_FIELD), displayName (REQUIRED si vide, TOO_LONG au-delà de 120 caractères), firstName et lastName (TOO_LONG), pronoun (INVALID_VALUE : hors elle, il, iel, neutre, casse tolérée et enregistrée en minuscules ; ces quatre champs ne sont pas revalidés quand la valeur envoyée est celle de la fiche), birthDate (INVALID_FORMAT si illisible, INVALID_DATE si future ou de plus de 120 ans), context ou followUp (INVALID_FORMAT : objet attendu). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/patients/{id}`

**Archive un patient**

Session praticien propriétaire du patient. Archivage logique : rien n'est supprimé, le patient disparaît de la liste par défaut (visible avec archived=true) et ses écritures sont refusées jusqu'à la restauration (POST /restore). Idempotent : archiver un patient déjà archivé renvoie aussi 204.

operationId : `archivePatient`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Patient archivé (ou déjà archivé) ; pas de corps. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/patients/{id}/flags`

**Pose un drapeau sur un patient**

Session praticien propriétaire du patient, patient actif (409 PATIENT_ARCHIVED sinon). Un seul drapeau actif par nature (watch, risk, shared_care) : le reposer est refusé tant qu'il n'a pas été levé. watch exige une raison. Réponse 201 avec la fiche complète du patient (et non le drapeau seul).

operationId : `addPatientFlag`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : [FlagRequest](#schema-flagrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [PatientDto](#schema-patientdto) (*/*) | Drapeau posé ; corps = fiche complète du patient. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé ; FLAG_ALREADY_ACTIVE : ce drapeau est déjà actif. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, code, message} avec field = flag.kind (REQUIRED si absente, INVALID_VALUE si inconnue) ou flag.reason (REQUIRED pour watch). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/patients/{id}/flags/{kind}`

**Lève un drapeau actif d'un patient**

Session praticien propriétaire du patient, patient actif (409 PATIENT_ARCHIVED sinon). Le drapeau levé n'apparaît plus dans flags ; il peut être reposé ensuite. Réponse 200 avec la fiche complète du patient.

operationId : `clearPatientFlag`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `kind` | path | `watch` \| `risk` \| `shared_care` | oui | Nature du drapeau à lever : watch (à surveiller), risk (risque) ou shared_care (suivi partagé). |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientDto](#schema-patientdto) (*/*) | Drapeau levé ; corps = fiche complète du patient. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant ; FLAG_NOT_ACTIVE : ce drapeau n'est pas actif sur le patient. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé, restaurer d'abord. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, code, message} avec field = kind (INVALID_VALUE : nature de drapeau inconnue). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/patients/{id}/restore`

**Restaure un patient archivé**

Session praticien propriétaire du patient. Lève l'archivage : le patient réapparaît dans la liste par défaut et accepte de nouveau les écritures. Contrairement aux autres écritures, la restauration est acceptée sur un patient archivé. Idempotent : sur un patient actif, renvoie la fiche inchangée en 200. Aucun corps de requête.

operationId : `restorePatient`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientDto](#schema-patientdto) (*/*) | Patient restauré ; corps = fiche complète. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PUT /api/patients/{id}/tags`

**Remplace la liste des tags d'un patient**

Session praticien propriétaire du patient, patient actif (409 PATIENT_ARCHIVED sinon). Remplacement complet : les tags absents du corps sont retirés du patient (liste vide = aucun tag). Les tags doivent exister (POST /api/tags) et ne pas être des émotions. Réponse 200 avec la fiche complète du patient.

operationId : `replacePatientTags`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : [TagsRequest](#schema-tagsrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientDto](#schema-patientdto) (*/*) | Tags remplacés ; corps = fiche complète du patient. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé, restaurer d'abord. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : libellé vide, errors[] {field, code, message} avec field = tags[i] et code REQUIRED ; TAG_IS_EMOTION : le libellé correspond à une émotion (utiliser l'émotion) ; TAG_UNKNOWN : le tag n'existe pas (le créer d'abord par POST /api/tags) ; errors[0] porte alors le même code. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/patients/{id}/versions`

**Liste l'historique des versions de la fiche d'un patient**

Session praticien propriétaire du patient ; fonctionne aussi pour un patient archivé. Une entrée par modification (PATCH), de la plus ancienne à la plus récente, avec l'instantané de la fiche après la modification ; la création (version 1) n'en a pas. Liste non paginée, vide tant que la fiche n'a jamais été modifiée.

operationId : `listPatientVersions`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [VersionDto](#schema-versiondto)[] (*/*) | Versions, de la plus ancienne à la plus récente. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-prise-de-rendez-vous-en-ligne"></a>Prise de rendez-vous en ligne

### `POST /api/public/booking/manage`

**Lit l'état d'un rendez-vous pris en ligne, par son lien de gestion**

Public, sans session ni cookie ; 60 requêtes par minute et par IP ; Cache-Control: no-store. Le jeton du lien de gestion (/rendez-vous/gerer/{jeton}) voyage dans le corps. Rend l'état du rendez-vous (pending, confirmed, cancelled avec cancelledBy, past), ses horaires, sa modalité et le praticien ; jamais le nom, l'e-mail ni le téléphone du demandeur. Le lien reste valable même si le praticien a désactivé la prise de rendez-vous ou dépublié sa fiche (slug et displayName valent alors null).

operationId : `getManagedBooking`

Corps (`application/json`) : [BookingTokenRequest](#schema-bookingtokenrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PublicAppointmentDto](#schema-publicappointmentdto) (*/*) | État du rendez-vous (manageToken toujours null). |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | BOOKING_TOKEN_INVALID : jeton inconnu (jamais émis, remplacé, ou demande purgée). |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : token REQUIRED (absent ou vide) ou OUT_OF_RANGE (plus de 200 caractères). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 60 requêtes par minute depuis cette adresse IP sur les routes publiques ; en-tête Retry-After et champ retryAfterSeconds en secondes. |

### `POST /api/public/booking/manage/cancel`

**Annule un rendez-vous pris en ligne, par son lien de gestion**

Public, sans session ni cookie ; 60 requêtes par minute et par IP ; Cache-Control: no-store. Le jeton du lien de gestion voyage dans le corps. Annulation ordinaire : le rendez-vous passe à cancelled (cancelledBy = visitor) et le praticien est prévenu par e-mail. Idempotente : sur un rendez-vous déjà annulé, quelle que soit la cause, rend son état sans rien changer ni envoyer. 409 APPOINTMENT_NOT_ACTIVE si le rendez-vous a commencé ou est terminé.

operationId : `cancelManagedBooking`

Corps (`application/json`) : [BookingTokenRequest](#schema-bookingtokenrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PublicAppointmentDto](#schema-publicappointmentdto) (*/*) | Rendez-vous annulé (ou déjà annulé) ; manageToken toujours null. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | BOOKING_TOKEN_INVALID : jeton inconnu (jamais émis, remplacé, ou demande purgée). |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_ACTIVE : le rendez-vous a commencé ou est terminé ; il ne peut plus être annulé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : token REQUIRED (absent ou vide) ou OUT_OF_RANGE (plus de 200 caractères). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 60 requêtes par minute depuis cette adresse IP sur les routes publiques ; en-tête Retry-After et champ retryAfterSeconds en secondes. |

### `GET /api/public/booking/practitioners/{slug}`

**Dit si la prise de rendez-vous en ligne est offerte, et avec quels réglages**

Public, sans session ni cookie ; 60 requêtes par minute et par IP ; Cache-Control: no-store. La prise de rendez-vous est offerte si la fiche du praticien est publiée, le praticien approuvé, la fonction activée (booking.enabled) et au moins une plage ouverte. La réponse donne le mode de confirmation, la durée d'un créneau, les modalités, le fuseau, le délai minimal et l'horizon ; jamais les plages ouvertes ni les rendez-vous. Sinon 404 BOOKING_NOT_AVAILABLE, même corps quelle que soit la cause.

operationId : `getPublicBooking`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `slug` | path | string | oui | Adresse publique (slug) du praticien. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PublicBookingDto](#schema-publicbookingdto) (*/*) | Prise de rendez-vous offerte ; réglages publics. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | BOOKING_NOT_AVAILABLE : prise de rendez-vous non offerte à cette adresse. Même corps pour toutes les causes, sans les distinguer (G Q78) : slug inconnu, fiche non publiée, praticien non approuvé (suspendu, rejeté, clos), fonction désactivée, aucune plage ouverte. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 60 requêtes par minute depuis cette adresse IP sur les routes publiques ; en-tête Retry-After et champ retryAfterSeconds en secondes. |

### `POST /api/public/booking/practitioners/{slug}/requests`

**Demande un rendez-vous en ligne ; un lien de vérification part par e-mail**

Public, sans session ni cookie ; 5 demandes par heure et par IP (429 RATE_LIMITED avec Retry-After), en plus de 60 requêtes par minute et par IP ; Cache-Control: no-store. Vérifications dans cet ordre : forme du corps (422 par champ) ; 404 BOOKING_NOT_AVAILABLE si la prise de rendez-vous n'est pas offerte ; 409 SLOT_NOT_AVAILABLE si startsAt n'est pas exactement le début d'un créneau offert (même calcul que GET …/slots) ou si la modalité n'est pas offerte. Sinon 202 sans corps, quelle que soit l'adresse saisie (G Q78) : la demande est enregistrée et un lien de vérification, valable 30 minutes, part par e-mail après la réponse ; ou bien elle est ignorée en silence, sans trace ni e-mail (pot de miel rempli, formulaire envoyé moins de 3 secondes après son affichage, ou affiché plus de 5 minutes dans le futur, déjà 3 demandes dans l'heure pour cette adresse). Rien n'est réservé et le praticien n'est pas prévenu avant la vérification ; une demande jamais vérifiée est effacée après 24 heures. Un échec d'envoi de l'e-mail ne change pas la réponse.

operationId : `createBookingRequest`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `slug` | path | string | oui | Adresse publique (slug) du praticien. |

Corps (`application/json`) : [CreateBookingRequest](#schema-createbookingrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 202 | — | Demande acceptée, ou ignorée en silence ; aucun corps. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON illisible sans champ identifiable. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | BOOKING_NOT_AVAILABLE : prise de rendez-vous non offerte à cette adresse. Même corps pour toutes les causes, sans les distinguer (G Q78) : slug inconnu, fiche non publiée, praticien non approuvé (suspendu, rejeté, clos), fonction désactivée, aucune plage ouverte. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SLOT_NOT_AVAILABLE : startsAt n'est pas le début d'un créneau offert (pris, hors plage, trop proche, au-delà de l'horizon), ou la modalité n'est pas offerte. Relire les créneaux. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : startsAt, modality, firstName, lastName, email, consent, formShownAt REQUIRED (absents ou vides) ; firstName, lastName (100), email (320), phone (30) OUT_OF_RANGE ; email, phone, startsAt, formShownAt INVALID_FORMAT ; modality, locale INVALID_VALUE (valeur non admise) ; consent INVALID_VALUE (différent de true). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 5 demandes par heure, ou plus de 60 requêtes par minute, depuis cette adresse IP ; en-tête Retry-After et champ retryAfterSeconds en secondes. |

### `GET /api/public/booking/practitioners/{slug}/slots`

**Liste les créneaux offerts d'un praticien sur une fenêtre de dates**

Public, sans session ni cookie ; 60 requêtes par minute et par IP ; Cache-Control: no-store. from et to sont des dates AAAA-MM-JJ dans le fuseau du praticien (timezone de la réponse), to inclus ; from absent = aujourd'hui dans ce fuseau, to absent = from + 13 jours ; 31 jours au plus. Chaque plage ouverte est découpée en créneaux de slotDurationMin minutes à partir de son début (le reste en fin de plage est ignoré). Un créneau est offert s'il commence au plus tôt maintenant + minNoticeHours, au plus tard le jour aujourd'hui + horizonDays, s'il ne chevauche aucun rendez-vous actif du praticien, et si aucun changement d'heure ne le traverse (une heure locale qui n'existe pas n'est jamais offerte, une heure répétée l'est une fois). Seuls les créneaux offerts sont publiés, en instants UTC triés par début : jamais un créneau pris, ni sa raison, ni un identifiant. Les vérifications se font dans cet ordre : 404, to avant from, fenêtre trop large.

operationId : `listPublicBookingSlots`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `slug` | path | string | oui | Adresse publique (slug) du praticien. |
| `from` | query | string (date) | non | Premier jour, inclus, AAAA-MM-JJ dans le fuseau du praticien. Défaut : aujourd'hui dans ce fuseau. |
| `to` | query | string (date) | non | Dernier jour, inclus, AAAA-MM-JJ dans le fuseau du praticien, au plus 30 jours après from. Défaut : from + 13 jours. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PublicSlotsDto](#schema-publicslotsdto) (*/*) | Créneaux offerts de la fenêtre (liste vide si aucun n'est libre). |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | BOOKING_NOT_AVAILABLE : prise de rendez-vous non offerte à cette adresse. Même corps pour toutes les causes, sans les distinguer (G Q78) : slug inconnu, fiche non publiée, praticien non approuvé (suspendu, rejeté, clos), fonction désactivée, aucune plage ouverte. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : to INVALID_VALUE (to précède from) ; from ou to INVALID_FORMAT (date illisible, AAAA-MM-JJ attendu). WINDOW_TOO_LARGE avec errors[0].field = to : plus de 31 jours, to inclus. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 60 requêtes par minute depuis cette adresse IP sur les routes publiques ; en-tête Retry-After et champ retryAfterSeconds en secondes. |

### `POST /api/public/booking/requests/verify`

**Vérifie l'e-mail d'une demande et crée le rendez-vous**

Public, sans session ni cookie ; 60 requêtes par minute et par IP ; Cache-Control: no-store. Le jeton du lien de vérification (/rendez-vous/confirmer/{jeton}) voyage dans le corps. À la première vérification réussie, le rendez-vous est créé : en attente de la réponse du praticien (status pending) si le praticien valide chaque demande, confirmé (status confirmed) en acceptation automatique ; le mode appliqué est celui du moment de la vérification. La réponse porte alors manageToken, le jeton du lien de gestion, renvoyé cette seule fois ; un e-mail le rappelle au demandeur et le praticien est prévenu. Un second appel avec le même jeton rend l'état courant du même rendez-vous, sans manageToken et sans nouvel e-mail. Le premier e-mail vérifié obtient le créneau : 409 SLOT_TAKEN s'il n'est plus offert, 409 BOOKING_ALREADY_ACTIVE si cette adresse a déjà un rendez-vous en ligne actif et à venir avec ce praticien ; dans ces deux cas rien n'est créé. Vérifications dans cet ordre : jeton inconnu (404), déjà vérifié (200), expiré (410), prise de rendez-vous plus offerte (404), rendez-vous déjà actif (409), créneau pris (409).

operationId : `verifyBookingRequest`

Corps (`application/json`) : [BookingTokenRequest](#schema-bookingtokenrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PublicAppointmentDto](#schema-publicappointmentdto) (*/*) | Rendez-vous créé (avec manageToken), ou déjà créé par ce jeton (sans manageToken). |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | BOOKING_TOKEN_INVALID : jeton inconnu (jamais émis, remplacé, ou demande purgée). Ou BOOKING_NOT_AVAILABLE : la prise de rendez-vous n'est plus offerte par ce praticien (fonction désactivée, fiche dépubliée, praticien non approuvé). |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SLOT_TAKEN : le créneau n'est plus offert (pris entre-temps, plus proposé, ou modalité plus offerte). BOOKING_ALREADY_ACTIVE : cette adresse a déjà un rendez-vous en ligne actif et à venir avec ce praticien. Rien n'est créé. |
| 410 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | BOOKING_TOKEN_EXPIRED : lien de vérification expiré (30 minutes) sans avoir été suivi ; il faut refaire la demande. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : token REQUIRED (absent ou vide) ou OUT_OF_RANGE (plus de 200 caractères). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 60 requêtes par minute depuis cette adresse IP sur les routes publiques ; en-tête Retry-After et champ retryAfterSeconds en secondes. |

## <a id="tag-profil-360"></a>Profil 360

### `GET /api/patients/{id}/profile-items`

**Lit tout le Profil 360 d'un patient**

Session praticien propriétaire du patient ; fonctionne aussi pour un patient archivé. Renvoie toutes les informations actives d'un coup, sans pagination (500 au plus par patient) ; une information retirée n'est plus renvoyée. Tri : rubrique dans l'ordre history, family, health, values_goals ; dans history, periodYear croissant (les informations sans année en dernier) puis createdAt ; ailleurs, createdAt croissant.

operationId : `listPatientProfileItems`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientProfileDto](#schema-patientprofiledto) (*/*) | Profil du patient (liste éventuellement vide). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien (ou d'un autre cabinet). EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/patients/{id}/profile-items`

**Ajoute une information au Profil 360**

Session praticien propriétaire du patient, patient actif (409 PATIENT_ARCHIVED sinon). L'information n'appartient à aucune séance et ne crée aucune entrée. La période (periodLabel, periodYear) n'est admise que dans history. Un patient compte 500 informations actives au plus (422 PROFILE_ITEM_LIMIT_REACHED au-delà). Réponse 201 avec l'information créée.

operationId : `createPatientProfileItem`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : [CreatePatientProfileItemRequest](#schema-createpatientprofileitemrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [PatientProfileItemDto](#schema-patientprofileitemdto) (*/*) | Information créée ; en-tête Location = /api/patients/{id}/profile-items/{itemId}. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_JSON : corps absent ou JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé, restaurer d'abord. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PROFILE_ITEM_LIMIT_REACHED : le patient a déjà 500 informations actives ; VALIDATION_FAILED avec errors[] {field, code, message} : category REQUIRED (absente) ou INVALID_VALUE (hors history, family, health, values_goals) ; title REQUIRED (absent ou vide) ou OUT_OF_RANGE (plus de 200 caractères) ; detail OUT_OF_RANGE (plus de 2 000 caractères) ; periodLabel OUT_OF_RANGE (plus de 60 caractères) ; periodYear OUT_OF_RANGE (hors 1900 à 2100) ; periodLabel ou periodYear INVALID_VALUE (rubrique autre que history) ; INVALID_FORMAT (valeur illisible, periodYear non entier) ; UNKNOWN_FIELD (clé inconnue). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/patients/{id}/profile-items/{itemId}`

**Corrige une information du Profil 360**

Session praticien propriétaire du patient, patient actif (409 PATIENT_ARCHIVED sinon). Correction partielle et sur place, sans version : une clé absente reste inchangée ; null efface detail, periodLabel ou periodYear ; title ne peut pas devenir vide. La rubrique peut changer : en quittant history, la période est effacée par le serveur. updatedAt avance si un champ change. Une information retirée ne se corrige plus (409 PROFILE_ITEM_ARCHIVED).

operationId : `updatePatientProfileItem`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `itemId` | path | string (uuid) | oui | Identifiant de l'information. |

Corps (`application/json`) : [UpdatePatientProfileItemRequest](#schema-updatepatientprofileitemrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [PatientProfileItemDto](#schema-patientprofileitemdto) (*/*) | Information corrigée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_JSON : corps absent ou JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant ; PROFILE_ITEM_NOT_FOUND : aucune information de ce patient avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé ; PROFILE_ITEM_ARCHIVED : information retirée du profil. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : category REQUIRED (null) ou INVALID_VALUE (hors history, family, health, values_goals) ; title REQUIRED (null ou vide) ou OUT_OF_RANGE (plus de 200 caractères) ; detail OUT_OF_RANGE (plus de 2 000 caractères) ; periodLabel OUT_OF_RANGE (plus de 60 caractères) ; periodYear OUT_OF_RANGE (hors 1900 à 2100) ; periodLabel ou periodYear INVALID_VALUE (non null avec une rubrique finale autre que history) ; INVALID_FORMAT (valeur illisible) ; UNKNOWN_FIELD (clé inconnue). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/patients/{id}/profile-items/{itemId}`

**Retire une information du Profil 360**

Session praticien propriétaire du patient, patient actif (409 PATIENT_ARCHIVED sinon). Archivage logique : rien n'est supprimé, l'information n'est plus renvoyée par la lecture et ne se corrige plus. Idempotent : retirer une information déjà retirée renvoie aussi 204. Aucune restauration n'existe.

operationId : `archivePatientProfileItem`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `itemId` | path | string (uuid) | oui | Identifiant de l'information. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Information retirée (ou déjà retirée) ; pas de corps. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant ; PROFILE_ITEM_NOT_FOUND : aucune information de ce patient avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED : patient archivé, restaurer d'abord. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-profil-annuaire"></a>Profil annuaire

### `GET /api/me/profile`

**Lit le profil d'annuaire du praticien connecté**

Session praticien. Le profil est créé vide au premier appel (nom affiché du compte, adresse publique slug unique dérivée du nom, non publié) ; les appels suivants le relisent. La profession vient du compte et n'est pas modifiable ici.

operationId : `get`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [ProfileDto](#schema-profiledto) (*/*) | Profil du praticien connecté. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SLUG_CONFLICT : impossible de générer une adresse publique unique à la création du profil, réessayer. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PUT /api/me/profile`

**Remplace les champs éditables du profil d'annuaire**

Session praticien. Remplace toutes les colonnes éditables : un champ absent reprend sa valeur par défaut (listes vides, interrupteurs show* à false, availability unknown, country FR, autres champs vides). published, slug, profession et la photo ne s'éditent pas ici (champs ignorés). Les listes fermées specialties et audiences n'acceptent que des codes actifs de GET /api/vocabulary/directory. Les textes sont rognés et un texte vide devient null. Limites : displayName 120 (obligatoire), titleLabel 120, contactPhone 30, contactEmail 254, websiteUrl 300, address 300, city 100, postalCode 20, responseDelay 60, fees 500, bio 1 200 caractères, 8 spécialités au plus.

operationId : `update`

Corps (`application/json`) : [UpdateProfileRequest](#schema-updateprofilerequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [ProfileDto](#schema-profiledto) (*/*) | Profil mis à jour. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_BODY : corps JSON illisible (syntaxe ou type de champ invalide). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SLUG_CONFLICT : impossible de générer une adresse publique unique à la création du profil, réessayer. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, message} (pas de code par champ), un élément par violation ; champs : displayName (absent, vide ou de plus de 120 caractères) ; titleLabel, contactPhone, contactEmail, websiteUrl, address, city, postalCode, responseDelay, fees, bio (longueur maximale dépassée) ; specialties, audiences, modalities, languages (valeur hors liste, inactive ou en double ; specialties : plus de 8 valeurs) ; availability (hors accepting, waitlist, closed, unknown) ; websiteUrl (pas une adresse http ou https) ; contactEmail (adresse invalide) ; country (pas un code ISO à deux lettres). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/profile/photo`

**Envoie la photo du profil d'annuaire**

Session praticien. Requête multipart/form-data avec la partie file : image JPEG ou PNG (signature vérifiée, pas le Content-Type). Limites : 5 Mo, 25 millions de pixels. La photo est recadrée en carré au centre, réduite à 512 px au plus, réécrite en JPEG sans métadonnées (EXIF et GPS supprimés) et remplace la précédente. Réponse : le profil mis à jour.

operationId : `uploadPhoto`

Corps (`multipart/form-data`) : object

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [ProfileDto](#schema-profiledto) (*/*) | Photo enregistrée ; profil mis à jour. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SLUG_CONFLICT : impossible de générer une adresse publique unique à la création du profil, réessayer. |
| 413 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PHOTO_TOO_LARGE : le fichier dépasse 5 Mo. |
| 415 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PHOTO_UNSUPPORTED : le fichier n'est ni un JPEG ni un PNG. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PHOTO_INVALID : fichier vide, image illisible ou corrompue ; PHOTO_TOO_LARGE_DIMENSIONS : image de plus de 25 millions de pixels. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/me/profile/photo`

**Retire la photo du profil d'annuaire**

Session praticien. Supprime la photo du profil ; idempotent : sans photo, répond aussi 204 sans effet.

operationId : `deletePhoto`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Photo retirée (ou déjà absente). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SLUG_CONFLICT : impossible de générer une adresse publique unique à la création du profil, réessayer. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/profile/publish`

**Publie le profil dans l'annuaire public**

Session praticien. Le dossier de vérification doit être approuvé et le profil complet : nom affiché, profession, ville, et au moins un moyen de contact affiché et renseigné (téléphone, e-mail ou adresse avec son interrupteur show* à true) ; les spécialités et publics enregistrés doivent être encore actifs. Sinon 409 PROFILE_INCOMPLETE avec missing[], sans rien publier. Idempotent : un profil déjà publié reste inchangé. Le profil est dépublié automatiquement quand le dossier est refusé ou le compte suspendu.

operationId : `publish`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Profil publié (ou déjà publié). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PROFILE_INCOMPLETE : conditions de publication non remplies, missing[] liste les éléments à fournir dans cet ordre : verification (dossier non approuvé), displayName, profession, city, contact (aucun moyen de contact affiché et renseigné), specialties ou audiences (code désactivé depuis l'enregistrement) ; SLUG_CONFLICT : impossible de générer une adresse publique unique à la création du profil, réessayer. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/profile/unpublish`

**Retire le profil de l'annuaire public**

Session praticien. Le profil cesse d'apparaître dans l'annuaire public (sa fiche répond 404 PROFILE_NOT_FOUND) mais reste éditable ; publishedAt est conservé. Idempotent : un profil non publié reste inchangé.

operationId : `unpublish`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Profil dépublié (ou déjà non publié). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SLUG_CONFLICT : impossible de générer une adresse publique unique à la création du profil, réessayer. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-preferences"></a>Préférences

### `GET /api/me/preferences`

**Préférences du compte (valeurs stockées complétées par les défauts)**

Session praticien. Renvoie toujours les 21 clés : la valeur enregistrée si elle est valide, sinon le défaut calculé selon la profession (coach : vocabulary.subjectLabel = client et entryTypes.medicationVisible = false ; psychiatre : entryTypes.medicationVisible = true). Les clés inconnues stockées ne sont pas renvoyées.

operationId : `getPreferences`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [Preferences](#schema-preferences) (application/json) | Les 21 préférences effectives du compte. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/me/preferences`

**Modifie les préférences (merge-patch RFC 7396, null = retour au défaut)**

Session praticien. Corps JSON plat (application/json ou application/merge-patch+json) avec seulement les clés à changer : les autres sont conservées. null remet la clé à son défaut ; une clé inconnue est ignorée sans erreur. Une seule valeur hors domaine rejette toute la requête (422, errors[].field = clé fautive) et rien n'est appliqué. Renvoie les 21 préférences effectives après fusion ; un PATCH qui ne change rien est un succès.

operationId : `updatePreferences`

Corps (`application/json`) : [Preferences](#schema-preferences)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [Preferences](#schema-preferences) (application/json) | Les 21 préférences effectives après fusion. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : field = la clé fautive (par exemple overview.window ou booking.windows), code INVALID_VALUE (valeur hors domaine ou mal formée) ou OUT_OF_RANGE (nombre hors bornes, par exemple booking.slotDurationMin, ou plus de 21 plages dans booking.windows) ; valeurs admises dans message ; rien n'est appliqué, même pour les clés valides du même PATCH. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-recherche"></a>Recherche

### `GET /api/patients/{id}/search`

**Recherche des entrées dans le dossier d'un patient**

Session praticien propriétaire du patient. Recherche plein texte en français, sans accents ni casse, classée par pertinence avec un boost x1,5 pour les entrées de moins de 90 jours ; sans texte, liste par date décroissante. Avec un texte (sans exclusion -mot) et moins de 3 résultats exacts, la page 1 est complétée par des résultats approchés (tolérance aux fautes, approximate=true). Extraits échappés en HTML avec <mark>. Syntaxe de q, filtres et facettes (chacune ignore son propre filtre) : voir les paramètres ; plusieurs valeurs d'un même filtre se combinent en « ou », les filtres entre eux en « et ». Les entrées privées d'un autre praticien ne sont jamais renvoyées. Pagination par numéro de page (exception au curseur) : 20 résultats par page, 500 pages au plus ; approchés sur la page 1 seulement. Quel que soit Accept-Language, un texte cherché en arabe est comparé mot à mot (les résultats approchés passent par des trigrammes), sans traitement propre à l'arabe (formes de l'alif, ta marbuta, article collé, racines) (G Q102) ; ce traitement est proposé pour un second temps.

operationId : `searchPatientEntries`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `q` | query | string | non | Texte et jetons de recherche, 200 caractères au maximum (400 TOO_LONG au-delà). Le texte suit la syntaxe web : mots (tous requis), "expression exacte", mot1 or mot2, -mot pour exclure. Jetons retirés du texte et appliqués comme filtres : tag:travail, émotion:anxiété (code ou libellé, emotion: accepté), avant:AAAA[-MM[-JJ]] (strictement avant le début de la période, before: accepté), après:AAAA[-MM[-JJ]] (à partir de la fin de la période, after: accepté ; après:2026-06 = dès le 1er juillet 2026, UTC). Valeur à espaces entre guillemets : tag:"vie pro". Préfixes sans casse ni accents ; un tag ou une émotion inconnus ne retiennent aucune entrée, sans erreur. |
| `types` | query | string[] | non | Types d'entrée à retenir ; paramètre répétable (types=note&types=event), en « ou ». Valeurs : note, event, situation, feeling, session, medication ; toute autre donne 400 UNKNOWN_TYPE. |
| `emotions` | query | string[] | non | Émotions à retenir (ressentis), par code ou libellé sans casse ni accents ; paramètre répétable, en « ou ». Une émotion inconnue ne retient aucune entrée. |
| `tags` | query | string[] | non | Libellés de tags à retenir, sans casse ni accents, « # » de tête toléré ; paramètre répétable, en « ou ». Un tag inconnu ne retient aucune entrée. |
| `from` | query | string | non | Début de période sur la date de l'entrée (occurred_from), inclus : date AAAA-MM-JJ (dès 00:00 UTC) ou instant ISO 8601 avec fuseau (2026-03-14T09:30:00Z). Autre format : 400 INVALID_DATE. |
| `to` | query | string | non | Fin de période sur la date de l'entrée, incluse : date AAAA-MM-JJ (jour entier compris) ou instant ISO 8601 avec fuseau. Ne doit pas être antérieure à from (la même journée est admise) : 400 RANGE_INVERTED sinon. |
| `sessionId` | query | string (uuid) | non | Ne retenir que les entrées rattachées à cette séance (identifiant). |
| `includeArchived` | query | boolean | non | true : inclure aussi les entrées archivées (archivedAt renseigné) ; false (défaut) : les exclure. |
| `page` | query | integer (int32) | non | Numéro de page, de 1 à 500 (défaut 1), 20 résultats par page ; hors bornes : 400 INVALID_PAGE. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EntrySearchResultDto](#schema-entrysearchresultdto) (*/*) | Résultats de la page, total exact, facettes et requête interprétée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SEARCH_BAD_REQUEST : errors[] {field, code, message}, toutes les erreurs ensemble ; codes par champ : q = TOO_LONG (plus de 200 caractères) ou INVALID_DATE (date invalide dans avant: ou après:), page = INVALID_PAGE (hors 1..500), from et to = INVALID_DATE, to = RANGE_INVERTED (to antérieur à from), types = UNKNOWN_TYPE, et INVALID_FORMAT sur le paramètre concerné pour une valeur non convertible (page non numérique, sessionId qui n'est pas un UUID, includeArchived non booléen, id qui n'est pas un UUID : field = id). Le contrôle de propriété passe avant les contrôles de q, page, from, to et types (patient d'un autre praticien : 403), mais pas avant INVALID_FORMAT, détecté à la conversion des paramètres. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-recours"></a>Recours

### `GET /api/admin/appeals`

**Liste les recours à examiner ou déjà examinés**

Administrateur avec 2FA. Filtre status : open (non examinés, par défaut), decided (examinés) ou all. Les recours open sont triés du plus ancien au plus récent (file de traitement), decided et all du plus récent au plus ancien. Pagination par curseur opaque : limit 50 par défaut, bornée à 1..200 sans erreur ; nextCursor est null sur la dernière page.

operationId : `listAdminAppeals`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `status` | query | `open` \| `decided` \| `all` | non | Recours à lister : open (défaut), decided ou all. Autre valeur : 422 INVALID_STATUS. |
| `cursor` | query | string | non | Curseur opaque (nextCursor de la page précédente, à renvoyer tel quel) ; absent pour la première page. Illisible : 422 INVALID_CURSOR. |
| `limit` | query | integer (int32) | non | Nombre maximal de recours par page : 50 par défaut, ramené dans l'intervalle 1 à 200 sans erreur. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AppealListDto](#schema-appeallistdto) (*/*) | Page de recours. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_STATUS (status, autre que open, decided, all), INVALID_CURSOR (cursor illisible). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/admin/appeals/{id}/decision`

**Accepte ou écarte un recours**

Administrateur avec 2FA, différent de l'auteur de la décision contestée. Le corps est validé en premier (422). accepted : le compte est réactivé comme par la réactivation manuelle (statut d'avant la suspension, ou docs_pending pour un dossier refusé), décision appeal_accepted au journal, un seul e-mail. dismissed : le compte reste inchangé, décision appeal_rejected, e-mail de réponse. Dans les deux cas la réponse est transmise au praticien, l'e-mail part de façon asynchrone après l'enregistrement, et le recours est clos : il ne peut plus être décidé ni redéposé pour la même décision.

operationId : `decideAdminAppeal`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du recours. |

Corps (`application/json`) : [AppealDecisionRequest](#schema-appealdecisionrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AppealItemDto](#schema-appealitemdto) (*/*) | Recours examiné, avec son issue. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps absent ou JSON illisible (code propre à ce module). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. ADMIN_ROLE_REQUIRED : compte sans rôle admin ; TWO_FACTOR_REQUIRED : double authentification non activée sur le compte admin. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPEAL_NOT_FOUND : aucun recours avec cet identifiant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPEAL_ALREADY_DECIDED : le recours a déjà été examiné ; APPEAL_SELF_REVIEW : l'administrateur est l'auteur de la décision contestée ; APPEAL_ACCOUNT_NOT_REACTIVABLE : outcome accepted alors que le compte n'est plus suspended ni rejected. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : INVALID_OUTCOME (outcome, autre que accepted ou dismissed), REQUIRED (messageToPractitioner), TOO_LONG (messageToPractitioner, plus de 4000 caractères). Contrôlé avant la recherche du recours. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/appeal`

**Dépose le recours d'un compte refusé ou suspendu**

Public, sans session : le praticien s'identifie par {email, password, otp?} dans le corps, car son compte refusé ou suspendu ne peut plus se connecter. Le corps est validé en premier (422), sans consommer de tentative. Le compte doit être rejected ou suspended (409 sinon) ; si la 2FA est active et que otp manque, réponse 202 avec otpRequired et rien n'est enregistré. Un seul recours ouvert à la fois et un seul par décision contestée ; 5 échecs en 15 minutes verrouillent le couple e-mail et IP 15 minutes (423). Dépôt inscrit au journal d'administration ; 201 sans en-tête Location.

operationId : `submitAppeal`

Corps (`application/json`) : [AppealRequest](#schema-appealrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [AppealCreatedDto](#schema-appealcreateddto) (*/*) | Recours enregistré, au statut open ; en attente d'un administrateur. |
| 202 | [AppealOtpRequiredDto](#schema-appealotprequireddto) (*/*) | Identifiants corrects, 2FA active et code absent : renvoyer la même requête avec otp. Rien n'est enregistré. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps absent ou JSON illisible (code propre à ce module, à la place de MALFORMED_JSON). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | INVALID_CREDENTIALS : e-mail inconnu, mot de passe incorrect ou code 2FA faux (message unique, sans indiquer lequel). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : mot de passe correct mais l'adresse e-mail n'a jamais été confirmée. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_NOT_SUSPENDED : identifiants corrects mais le compte n'est ni refusé ni suspendu ; APPEAL_NOT_ALLOWED : aucune décision de refus ou de suspension à contester ; APPEAL_ALREADY_OPEN : un recours est déjà en attente ; APPEAL_ALREADY_USED : la décision contestée a déjà fait l'objet d'un recours examiné. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} ; codes de champ : REQUIRED (email, password, message), TOO_SHORT (message, moins de 20 caractères), TOO_LONG (message, plus de 4000 caractères). |
| 423 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_LOCKED : 5 échecs d'identification en 15 minutes ; réessayer après retryAfterSeconds. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : plus de 10 dépôts par heure depuis la même adresse IP. |

## <a id="tag-rendez-vous"></a>Rendez-vous

### `POST /api/appointments`

**Crée un rendez-vous depuis un créneau**

Session praticien, propriétaire du patient. Le praticien et le cabinet viennent de la session. Le rendez-vous vise exactement un de patientId (patient du praticien, non archivé) et guest (invité, G Q60 : personne sans fiche patient, décrite par nom, prénom, téléphone et e-mail, purgée 6 mois après la fin ou l'annulation du rendez-vous ; elle n'apparaît ni dans les patients, ni dans la recherche). La fin vaut startsAt + durationMin. Statut planned, ou tentative si tentative = true (« À confirmer »). Les rendez-vous actifs du praticien qui chevauchent le créneau sont renvoyés dans conflicts sans empêcher la création ; un rendez-vous annulé ne compte pas. Avec recurrence (G Q55), une ligne par occurrence est créée dans la même transaction, toutes avec le même seriesId, le même statut et la même note, toutes les everyWeeks semaines à la même heure locale dans le fuseau tz (défaut Europe/Paris), count fois ou jusqu'à until inclus ; au-delà de 26 occurrences, rien n'est créé (422 TOO_MANY_OCCURRENCES). conflicts agrège alors les chevauchements de chaque occurrence, occurrenceStartsAt indiquant laquelle. Chaque occurrence se déplace et s'annule ensuite seule ; aucune règle de répétition n'est stockée. L'origine du rendez-vous créé est toujours practitioner. status, origin, practitionerId, tenantId, sessionEntryId, authorType et submissionId sont refusés (UNKNOWN_FIELD).

operationId : `createAppointment`

Corps (`application/json`) : [CreateAppointmentRequest](#schema-createappointmentrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [AppointmentCreatedDto](#schema-appointmentcreateddto) (*/*) | Rendez-vous créé, ou occurrences de la série créées ; en-tête Location = /api/appointments/{id} de la première occurrence. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : corps JSON absent ou illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED (errors[0].field = patientId) : patient archivé ; TOO_MANY_OCCURRENCES (errors[0].field = recurrence) : plus de 26 occurrences, rien n'est créé ; VALIDATION_FAILED avec errors[] : patientId REQUIRED (ni patientId ni guest) ; guest INVALID_VALUE (patientId et guest ensemble) ; guest.lastName REQUIRED ; guest.firstName, guest.lastName OUT_OF_RANGE (plus de 100 caractères) ; guest.phone OUT_OF_RANGE (plus de 30 caractères) ou INVALID_FORMAT (autre chose que chiffres, espaces, +, point, tiret, parenthèses) ; guest.email OUT_OF_RANGE (plus de 320 caractères) ou INVALID_FORMAT (pas une adresse e-mail) ; startsAt, durationMin, modality ou recurrence.everyWeeks REQUIRED ; durationMin OUT_OF_RANGE (hors 5 à 600) ; modality INVALID_VALUE (hors in_person, video, phone) ; planningNote OUT_OF_RANGE (plus de 2 000 caractères) ; recurrence.everyWeeks INVALID_VALUE (hors 1, 2, 4) ; recurrence.count OUT_OF_RANGE (moins de 1) ; recurrence REQUIRED (ni count ni until) ou INVALID_VALUE (count et until ensemble) ; recurrence.until INVALID_VALUE (avant le premier rendez-vous) ; tz INVALID_VALUE (fuseau inconnu) ; INVALID_FORMAT (date ou UUID illisible) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/appointments/{id}`

**Détail d'un rendez-vous**

Session praticien. Rendez-vous du praticien courant, avec son patient (nom affiché, date de naissance, archivé). Le rendez-vous d'un autre praticien répond 404.

operationId : `getAppointment`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du rendez-vous. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AppointmentDto](#schema-appointmentdto) (*/*) | Rendez-vous. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_FOUND : rendez-vous inexistant ou d'un autre praticien. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/appointments/{id}`

**Déplace ou modifie un rendez-vous**

Session praticien. Fusion partielle : startsAt déplace le rendez-vous en gardant sa durée, durationMin la change en gardant le début, modality et planningNote se remplacent ; un champ absent reste inchangé, planningNote à null efface la note. guest corrige l'identité d'un rendez-vous invité (G Q60) : lastName obligatoire et remplacé, firstName, phone et email absents restent inchangés, une chaîne vide les efface ; 422 INVALID_VALUE sur guest si le rendez-vous vise un patient ou si l'invité est purgé. Refusé si le rendez-vous est annulé ou terminé (409). Les chevauchements du nouveau créneau sont renvoyés dans conflicts sans empêcher la modification. patientId, tentative (passer par /confirm), recurrence, status, origin, practitionerId, tenantId, sessionEntryId, authorType et submissionId sont refusés (UNKNOWN_FIELD).

operationId : `updateAppointment`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du rendez-vous. |

Corps (`application/json`) : [UpdateAppointmentRequest](#schema-updateappointmentrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AppointmentUpdatedDto](#schema-appointmentupdateddto) (*/*) | Rendez-vous modifié et chevauchements. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_FOUND : rendez-vous inexistant ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_ACTIVE : le rendez-vous est annulé ou terminé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : durationMin OUT_OF_RANGE (hors 5 à 600) ; modality INVALID_VALUE ; planningNote OUT_OF_RANGE (plus de 2 000 caractères) ; guest INVALID_VALUE (rendez-vous patient ou invité purgé) ; guest.lastName REQUIRED ; guest.phone, guest.email INVALID_FORMAT ; guest.* OUT_OF_RANGE ; INVALID_FORMAT (date illisible) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/appointments/{id}/attach-patient`

**Rattache un rendez-vous invité à un patient**

Session praticien, propriétaire du patient. Le jour où l'invité (personne sans fiche, G Q60) devient patient, le praticien crée sa fiche puis y rattache le rendez-vous : patient renseigné, nom, prénom et téléphone de l'invité effacés du rendez-vous. Avec includeSameGuest = true, tous les autres rendez-vous invités non purgés du praticien ayant les mêmes nom, prénom et téléphone (casse et espaces ignorés) sont rattachés aussi, quel que soit leur statut. Le patient doit être au praticien et non archivé. Refusé si le rendez-vous vise déjà un patient ou si l'invité est purgé (409). Répond les rendez-vous rattachés, triés par début.

operationId : `attachPatient`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du rendez-vous invité. |

Corps (`application/json`) : [AttachPatientRequest](#schema-attachpatientrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AttachedAppointmentsDto](#schema-attachedappointmentsdto) (*/*) | Rendez-vous rattachés. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_FOUND : rendez-vous inexistant ou d'un autre praticien ; PATIENT_NOT_FOUND : patient inexistant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_ACTIVE : le rendez-vous vise déjà un patient, ou l'invité est purgé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_ARCHIVED (errors[0].field = patientId) : patient archivé ; VALIDATION_FAILED avec errors[] : patientId REQUIRED ; INVALID_FORMAT (UUID illisible) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/appointments/{id}/cancel`

**Annule un rendez-vous**

Session praticien. Le rendez-vous passe à cancelled avec la date d'annulation et le motif facultatif ; il n'est jamais supprimé. Idempotent : annuler un rendez-vous déjà annulé répond 200 sans rien changer (motif et date d'origine gardés). Refusé si le rendez-vous est terminé (409). Corps facultatif.

operationId : `cancelAppointment`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du rendez-vous. |

Corps (`application/json`) : [CancelAppointmentRequest](#schema-cancelappointmentrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AppointmentDto](#schema-appointmentdto) (*/*) | Rendez-vous annulé. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_FOUND : rendez-vous inexistant ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_ACTIVE : le rendez-vous est terminé (séance rattachée). |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : reason OUT_OF_RANGE (plus de 500 caractères) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/appointments/{id}/confirm`

**Confirme un rendez-vous à confirmer**

Session praticien. Fait passer un rendez-vous tentative (« À confirmer ») à planned. Tout autre statut répond 409. Aucun corps.

operationId : `confirmAppointment`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du rendez-vous. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AppointmentDto](#schema-appointmentdto) (*/*) | Rendez-vous confirmé. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_FOUND : rendez-vous inexistant ou d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | APPOINTMENT_NOT_ACTIVE : le rendez-vous n'est pas à confirmer (planned, annulé ou terminé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/appointments/series/{seriesId}/cancel`

**Annule une série de rendez-vous**

Session praticien. Annule toutes les occurrences encore actives (planned, tentative) de la série du praticien courant, déplacées ou non, avec le même motif facultatif ; les occurrences déjà annulées ou terminées restent telles quelles. Rien n'est supprimé. C'est l'« Annuler » du message affiché après la création d'une série. Répond toutes les occurrences de la série dans leur état final. Une série d'un autre praticien répond 404. Corps facultatif.

operationId : `cancelSeries`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `seriesId` | path | string (uuid) | oui | Identifiant de la série (seriesId). |

Corps (`application/json`) : [CancelAppointmentRequest](#schema-cancelappointmentrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [AppointmentSeriesDto](#schema-appointmentseriesdto) (*/*) | Occurrences de la série, état final. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant qui n'est pas un UUID, ou corps JSON illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SERIES_NOT_FOUND : aucune occurrence de cette série n'est au praticien. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : reason OUT_OF_RANGE (plus de 500 caractères) ; UNKNOWN_FIELD (champ refusé). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-seances"></a>Séances

### `POST /api/patients/{id}/sessions/contact`

**Consigne un contact hors rendez-vous comme une séance déjà clôturée**

Session praticien, propriétaire du patient. Crée une séance de genre contact (téléphone ou e-mail), clôturée d'emblée, à la date indiquée, dont le texte devient le compte rendu. N'affecte pas la séance éventuellement ouverte. Réponse 201 avec Location. authorType et submissionId sont refusés (UNKNOWN_FIELD).

operationId : `recordContact`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : [RecordContactRequest](#schema-recordcontactrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [EntryDto](#schema-entrydto) (*/*) | Contact consigné ; en-tête Location = /api/entries/{id} de la séance. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant du patient qui n'est pas un UUID, ou corps JSON absent ou illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : modality REQUIRED ou INVALID_VALUE (hors phone, email), occurredFrom REQUIRED ou INVALID_FORMAT (date illisible), body REQUIRED (texte vide) ; UNKNOWN_FIELD si authorType ou submissionId est envoyé. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/patients/{id}/sessions/current`

**Donne la séance courante du patient**

Session praticien, propriétaire du patient. La séance courante est la séance ouverte, sinon la dernière séance ou le dernier contact clôturé, sinon la séance d'accueil. C'est celle à laquelle une entrée sans sessionId est rattachée. L'accueil étant créé de façon asynchrone après la création du patient, il peut manquer brièvement.

operationId : `getCurrentSession`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EntryDto](#schema-entrydto) (*/*) | Séance courante (entrée de type session). |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant du patient qui n'est pas un UUID. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant ; NO_CURRENT_SESSION : le patient n'a aucune séance. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/patients/{id}/sessions/start`

**Démarre une séance maintenant pour le patient**

Session praticien, propriétaire du patient. Une seule séance peut être ouverte par patient (la séance d'accueil créée avec le patient ne compte pas). La séance démarre à l'instant présent, durée inconnue jusqu'à la clôture (POST /api/sessions/{id}/close). Réponse 201 avec Location. authorType et submissionId sont refusés (UNKNOWN_FIELD).

operationId : `startSession`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |

Corps (`application/json`) : [StartSessionRequest](#schema-startsessionrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [EntryDto](#schema-entrydto) (*/*) | Séance ouverte créée ; en-tête Location = /api/entries/{id} de la séance. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant du patient qui n'est pas un UUID, ou corps JSON absent ou illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : patient inexistant. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_ALREADY_OPEN : une séance est déjà ouverte pour ce patient. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] : modality REQUIRED (absente) ou INVALID_VALUE (vide ou hors in_person, video, phone, email) ; UNKNOWN_FIELD si authorType ou submissionId est envoyé. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/sessions/{id}/close`

**Clôture une séance ouverte en figeant durée, fin et compte rendu**

Session praticien, propriétaire du patient de la séance. La durée (sinon la durée par défaut du praticien, 60 minutes à défaut), l'heure de fin et le compte rendu (summary) sont figés dans une nouvelle version, même dans la fenêtre de grâce de 1 h 15. Une séance ne se clôture qu'une fois. authorType et submissionId sont refusés (UNKNOWN_FIELD). Le corps est obligatoire, un objet vide convient.

operationId : `closeSession`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la séance (entrée de type session). |

Corps (`application/json`) : [CloseSessionRequest](#schema-closesessionrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EntryDto](#schema-entrydto) (*/*) | Séance clôturée : nouvelle version portant durée, fin et compte rendu. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MALFORMED_REQUEST : identifiant de la séance qui n'est pas un UUID, ou corps JSON absent ou illisible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : la séance appartient au dossier d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ENTRY_NOT_FOUND : séance inexistante. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_ALREADY_CLOSED : la séance est déjà clôturée ; ENTRY_ARCHIVED : la séance est archivée. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_INVALID : l'entrée désignée n'est pas une séance (code racine, errors[0].field = sessionId) ; VALIDATION_FAILED avec errors[] : durationMin OUT_OF_RANGE (hors 1 à 600) ou INVALID_FORMAT, UNKNOWN_FIELD si authorType ou submissionId est envoyé. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-securite-du-compte"></a>Sécurité du compte

### `GET /api/me/security`

**Sessions actives et connexion précédente du praticien connecté**

Session praticien. Liste les sessions non expirées du praticien (jamais celles d'un autre compte), la plus récemment utilisée d'abord, avec l'appareil déduit de l'User-Agent, les dates d'ouverture, de dernier appel et d'expiration, et current sur la session qui porte l'appel ; lastLogin donne la connexion précédente (la dernière connexion réussie antérieure à l'ouverture de la session courante, null à la première connexion ou pour une session ouverte avant cette fonction). Aucune adresse IP, aucun User-Agent brut ni identifiant du cookie n'est rendu. Les sessions ouvertes avant cette fonction et les anciennes connexions ont device = null. La ville n'est pas renseignée en V1 : city vaut toujours null. Révoquer une session : POST /api/me/sessions/{id}/revoke.

operationId : `getMeSecurity`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [MeSecurityResponse](#schema-mesecurityresponse) (*/*) | Sécurité du compte. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/sessions/{id}/revoke`

**Révoque une autre session du praticien**

Session praticien. Ferme la session désignée (id lu dans GET /api/me/security) : une requête avec son ancien cookie reçoit aussitôt 401. L'opération est consignée (session_revoked). 404 si l'id est inconnu, malformé, expiré ou appartient à un autre compte (même réponse dans tous les cas) ; 409 si c'est la session courante : utiliser POST /api/auth/logout.

operationId : `revokeSession`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant opaque d'une session de GET /api/me/security. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Session révoquée. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | SESSION_NOT_FOUND : session inconnue, expirée ou d'un autre compte. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | CURRENT_SESSION : c'est la session qui porte l'appel, utiliser POST /api/auth/logout. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-tags"></a>Tags

### `GET /api/tags`

**Liste les tags actifs du praticien**

Session praticien. Renvoie uniquement ses propres tags actifs (les tags fusionnés dans un autre sont absents), triés par libellé normalisé. Liste complète, non paginée.

operationId : `list`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [TagView](#schema-tagview)[] (*/*) | Tags actifs du praticien. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/tags`

**Crée un tag pour le praticien**

Session praticien. Le tag lui appartient. Un libellé équivalent à un tag actif existant (sans casse, accents ni « # ») est refusé ; un libellé qui correspond à une émotion globale ou à une de ses émotions personnalisées aussi, avec la propriété suggestedEmotion (émotion à utiliser à la place). Le libellé d'un tag fusionné est de nouveau libre.

operationId : `create`

Corps (`application/json`) : [TagRequest](#schema-tagrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [TagView](#schema-tagview) (*/*) | Tag créé ; corps = tag. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TAG_EXISTS : un tag actif porte déjà ce libellé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, message} avec field = label (obligatoire) ; TAG_IS_EMOTION : le libellé est déjà une émotion, errors[] avec field = label et propriété suggestedEmotion (objet EmotionView). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/tags/{id}`

**Renomme un tag du praticien**

Session praticien propriétaire du tag ; un tag déjà fusionné est introuvable. Mêmes règles de libellé qu'à la création ; le nouveau libellé peut différer du précédent seulement par la casse ou les accents. Le renommage s'applique partout où le tag est utilisé (patients, entrées).

operationId : `rename`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du tag. |

Corps (`application/json`) : [TagRequest](#schema-tagrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [TagView](#schema-tagview) (*/*) | Tag renommé ; corps = tag. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TAG_NOT_FOUND : tag inexistant, archivé (fusionné) ou appartenant à un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TAG_EXISTS : un autre tag actif porte déjà ce libellé. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, message} avec field = label (obligatoire) ; TAG_IS_EMOTION : le libellé est déjà une émotion, avec propriété suggestedEmotion. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/tags/{id}/merge`

**Fusionne un tag dans un autre**

Session praticien propriétaire des deux tags, tous deux actifs. Le tag source (id du chemin) est archivé et son libellé redevient libre ; ses patients et ses entrées sont rattachés au tag cible sans doublon, et son compteur d'usages s'ajoute à celui de la cible. Réponse 200 avec le tag cible mis à jour.

operationId : `merge`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du tag source, celui qui est absorbé puis archivé. |

Corps (`application/json`) : [MergeTagRequest](#schema-mergetagrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [TagView](#schema-tagview) (*/*) | Fusion faite ; corps = tag cible. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | TAG_NOT_FOUND : tag source ou tag cible inexistant, archivé (fusionné) ou appartenant à un autre praticien. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, message} avec field = targetId (absent, ou identique à la source). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-vocabulaire"></a>Vocabulaire

### `GET /api/vocabulary/emotions`

**Liste les émotions utilisables par le praticien**

Session praticien. Renvoie les 29 émotions globales du produit plus les émotions personnalisées actives du praticien connecté (jamais celles d'un autre praticien) ; les émotions fusionnées sont absentes. Tri : globales d'abord, puis par famille, niveau d'intensité (non renseigné en dernier) et libellé. Liste complète, non paginée.

operationId : `emotions`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EmotionView](#schema-emotionview)[] (*/*) | Émotions actives (globales et personnalisées). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/vocabulary/entry-types`

**Liste les types d'entrées cliniques**

Session praticien. Les six types d'entrées actifs (note, event, situation, feeling, session, medication), triés par sortOrder. Catalogue identique pour tous les praticiens, liste complète, non paginée.

operationId : `entryTypes`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EntryTypeView](#schema-entrytypeview)[] (*/*) | Types d'entrées actifs. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/vocabulary/link-types`

**Liste les types de liens et leur matrice source/cible**

Session praticien. Les cinq types de liens actifs (G Q112), triés par sortOrder : triggers, treats, worsens, relieves, co_occurs (le lien neutre « lié à », en dernier), avec les types d'entrée admis en source et en cible : un lien dont la source ou la cible sort de cette matrice est refusé à la création. Les types retirés (caused_by, follows, part_of) n'y figurent pas et sont refusés à l'écriture (UNKNOWN_LINK_TYPE) ; un lien ancien peut encore en porter un. Avec retired=true, la réponse est la liste de ces trois types retirés seulement, même forme : elle sert à afficher le libellé et le trait d'un lien ancien (arête du graphe, filtre), jamais à proposer un type. Catalogue identique pour tous les praticiens, liste complète, non paginée.

operationId : `linkTypes`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `retired` | query | boolean | non | false (défaut) : les cinq types proposés à la saisie. true : les trois types retirés de la saisie (caused_by, follows, part_of), pour lire un lien ancien. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [LinkTypeView](#schema-linktypeview)[] (*/*) | Types de liens actifs ; avec retired=true, types retirés de la saisie. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-vocabulaire-de-lannuaire"></a>Vocabulaire de l'annuaire

### `GET /api/vocabulary/directory`

**Liste les valeurs admises pour remplir le profil d'annuaire**

Session praticien. Rend les spécialités et publics actifs (administrables), les modalités et les langues proposées ; les codes sont ceux à envoyer dans le profil (PUT /api/me/profile) et dans les filtres de l'annuaire public. Listes complètes, non paginées. Le même contenu est servi sans session par GET /api/public/directory/vocabulary.

operationId : `get_1`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [DirectoryVocabularyDto](#schema-directoryvocabularydto) (*/*) | Listes fermées de l'annuaire. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-vue-densemble"></a>Vue d'ensemble

### `GET /api/patients/{id}/overview`

**Synthèse clinique d'un patient sur une fenêtre de temps**

Session praticien propriétaire du patient (fonctionne aussi pour un patient archivé). Une seule réponse porte tout : faits clés, situations actives, tendance d'intensité (moyenne glissante sur 7 jours, 90 points au plus, repères de séances et de médicaments), émotions dominantes comparées à la fenêtre précédente, ressentis réels, brouillons, entrées depuis la dernière séance, 5 séances récentes et résumé « En bref » rédigé par règles, sans IA, dans la langue d'Accept-Language (français par défaut). Quand Accept-Language demande l'arabe (ar), ce résumé est rendu en français (G Q102) ; le passage à l'arabe est proposé pour un second temps. La fenêtre window borne la tendance, les émotions et les ressentis. Les données viennent d'une projection recalculée à la volée si elle est en retard sur le dossier : la réponse n'est jamais obsolète ; recentActivity est lu en direct. Entrées archivées exclues, entrées privées du praticien incluses.

operationId : `getPatientOverview`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du patient. |
| `window` | query | `30d` \| `90d` \| `12m` | non | Fenêtre de la tendance, des émotions dominantes et des ressentis, jusqu'à aujourd'hui (jours UTC) : 30d = 30 jours, 90d = 90 jours (défaut), 12m = 12 mois (un point par semaine). Absent ou vide : 90d. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [OverviewDto](#schema-overviewdto) (*/*) | Synthèse du patient pour la fenêtre demandée. |
| 400 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | OVERVIEW_BAD_REQUEST : paramètre invalide, errors[] {field, code, message} avec field = window et code = INVALID_WINDOW (valeur autre que 30d, 90d, 12m ; la casse compte). Le contrôle de propriété passe avant : un patient d'un autre praticien reste en 403. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_FORBIDDEN : patient d'un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | PATIENT_NOT_FOUND : aucun patient avec cet identifiant. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-verification-du-praticien"></a>Vérification du praticien

### `PATCH /api/me/professional-info`

**Met à jour n° professionnel, téléphone, adresse et exercice à distance**

Session praticien (compte confirmé). Mise à jour partielle : un champ absent ou null est inchangé, une chaîne vide l'efface. Possible quel que soit l'état du dossier. Aucune modification n'est appliquée si un champ est invalide. Renvoie les informations enregistrées.

operationId : `updateProfessionalInfo`

Corps (`application/json`) : [ProfessionalInfoRequest](#schema-professionalinforequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [ProfessionalInfoDto](#schema-professionalinfodto) (*/*) | Informations professionnelles à jour. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_NOT_FOUND : compte du praticien introuvable. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : INVALID_FIELD, field = professionalNumber (4 à 20 caractères : lettres, chiffres, espace, tiret), phone (6 à 30 caractères : chiffres, + espace ( ) . tiret) ou address.street, address.postalCode, address.city (200 caractères au maximum). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/me/verification`

**État du dossier professionnel, justificatifs, pièces manquantes**

Session praticien (compte confirmé). Renvoie l'état de la vérification (email_pending, docs_pending, under_review, approved, needs_more, rejected, suspended, closed), les justificatifs actifs, les types obligatoires manquants (missing) et conseillés (recommended), les décisions reçues avec leur message et les informations professionnelles. La note interne de l'administrateur n'est jamais exposée.

operationId : `getVerification`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [VerificationDto](#schema-verificationdto) (*/*) | Dossier professionnel du praticien. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_NOT_FOUND : compte du praticien introuvable. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/verification/documents`

**Dépose un justificatif (PDF, JPEG ou PNG, 10 Mo au maximum)**

Session praticien (compte confirmé), requête multipart/form-data : le fichier dans le champ file ; type, title, issuer et year sont lus comme paramètres de requête ou champs du formulaire (équivalents pour le serveur) ; type, title et file sont obligatoires (422 sinon). Autorisé seulement en docs_pending et needs_more ; 20 justificatifs actifs au maximum. Le format est reconnu d'après le contenu du fichier (jamais l'extension) ; les images sont ré-encodées sans métadonnées (EXIF, GPS), les PDF conservés tels quels. Le fichier est stocké chiffré. Limites : 10 Mo par fichier, image de 25 millions de pixels au maximum. Réponse 201 avec le justificatif créé.

operationId : `uploadDocument`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `type` | query | string | non | Nature du justificatif : diploma, registration, certification, professional_card, identity ou other. Obligatoire. |
| `title` | query | string | non | Intitulé du justificatif, 200 caractères au maximum. Obligatoire. |
| `issuer` | query | string | non | Établissement ou organisme émetteur, 200 caractères au maximum. Facultatif. |
| `year` | query | string | non | Année d'obtention, entier de 1950 à 2100. Facultatif. |

Corps (`multipart/form-data`) : object

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [DocumentDto](#schema-documentdto) (*/*) | Justificatif déposé. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_NOT_FOUND : compte du praticien introuvable. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VERIFICATION_LOCKED : le dossier n'est pas modifiable dans son état actuel (hors docs_pending et needs_more) ; DOCUMENT_LIMIT : 20 justificatifs au maximum par dossier. |
| 413 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_TOO_LARGE : le fichier dépasse 10 Mo (au-delà du plafond global de la requête multipart, la réponse est UPLOAD_TOO_LARGE). |
| 415 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_UNSUPPORTED : seuls les fichiers PDF, JPEG et PNG sont acceptés. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED avec errors[] {field, code, message} : INVALID_TYPE (type inconnu ou absent), INVALID_TITLE (title vide ou de plus de 200 caractères), INVALID_ISSUER (issuer de plus de 200 caractères), INVALID_YEAR (year hors de 1950 à 2100 ou non numérique) ; DOCUMENT_INVALID : fichier absent ou vide, image illisible ou corrompue, image de plus de 25 millions de pixels. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/me/verification/documents/{id}`

**Métadonnées d'un justificatif (403 s'il appartient à un autre praticien)**

Session praticien (compte confirmé), propriétaire du justificatif. Renvoie les métadonnées, jamais le fichier (voir /url et /file). Un justificatif retiré est introuvable ; un justificatif purgé reste lisible en métadonnées (purged = true).

operationId : `getDocument`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du justificatif. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [DocumentDto](#schema-documentdto) (*/*) | Métadonnées du justificatif. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_FORBIDDEN : le justificatif appartient à un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_NOT_FOUND : justificatif inexistant ou retiré. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `DELETE /api/me/verification/documents/{id}`

**Retire un justificatif (docs_pending ou needs_more seulement)**

Session praticien (compte confirmé), propriétaire du justificatif. Autorisé seulement en docs_pending et needs_more. Le justificatif disparaît du dossier (suppression logique) et son fichier stocké est effacé.

operationId : `deleteDocument`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du justificatif. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 204 | — | Justificatif retiré. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_FORBIDDEN : le justificatif appartient à un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_NOT_FOUND : justificatif inexistant ou déjà retiré ; ACCOUNT_NOT_FOUND : compte du praticien introuvable. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VERIFICATION_LOCKED : le dossier n'est pas modifiable dans son état actuel (hors docs_pending et needs_more). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/me/verification/documents/{id}/file`

**Sert le justificatif déchiffré (URL signée, praticien propriétaire)**

Session praticien (compte confirmé), propriétaire du justificatif, avec la signature obtenue par GET .../url (exp et sig, valables 5 minutes). Renvoie le fichier déchiffré dans son type d'origine (PDF, JPEG ou PNG), en Content-Disposition inline, Cache-Control no-store et X-Content-Type-Options nosniff. Chaque lecture est inscrite au journal d'accès aux documents (adresse IP du client).

operationId : `getDocumentFile`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du justificatif. |
| `exp` | query | integer (int64) | non | Échéance de la signature, en secondes depuis l'epoch Unix (UTC), telle que renvoyée dans l'url de GET .../url. Sa valeur est signée : ne pas la modifier. |
| `sig` | query | string | non | Signature de l'URL, telle que renvoyée dans l'url de GET .../url. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | string (binary) (application/pdf) | Fichier du justificatif (corps binaire). |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_FORBIDDEN : le justificatif appartient à un autre praticien ; SIGNED_URL_INVALID : exp ou sig absent, signature incorrecte ou URL expirée. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_NOT_FOUND : justificatif inexistant ou retiré. |
| 410 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_PURGED : le fichier a été supprimé du stockage. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `GET /api/me/verification/documents/{id}/url`

**URL signée de 5 minutes pour lire le justificatif déchiffré**

Session praticien (compte confirmé), propriétaire du justificatif. Renvoie un chemin relatif signé (paramètres exp et sig) valable 5 minutes, à appeler en GET avec la même session pour obtenir le fichier déchiffré (voir /file). Un justificatif purgé n'a plus de fichier : 410.

operationId : `getDocumentUrl`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant du justificatif. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [SignedUrlDto](#schema-signedurldto) (*/*) | URL signée et date d'expiration. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_FORBIDDEN : le justificatif appartient à un autre praticien. EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_NOT_FOUND : justificatif inexistant ou retiré. |
| 410 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | DOCUMENT_PURGED : le fichier a été supprimé du stockage. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/verification/submit`

**Soumet le dossier pour vérification (409 avec les pièces manquantes)**

Session praticien (compte confirmé). Autorisé seulement en docs_pending et needs_more, avec un diplôme et une pièce d'identité au moins parmi les justificatifs non purgés ; sinon 409 VERIFICATION_INCOMPLETE avec missing[] (types obligatoires absents). Succès : le dossier passe en under_review, la soumission est consignée et les administrateurs sont notifiés par e-mail. Renvoie le dossier à jour.

operationId : `submitVerification`

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [VerificationDto](#schema-verificationdto) (*/*) | Dossier soumis, statut under_review. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | ACCOUNT_NOT_FOUND : compte du praticien introuvable. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VERIFICATION_LOCKED : le dossier n'est pas soumettable dans son état actuel (hors docs_pending et needs_more) ; VERIFICATION_INCOMPLETE : justificatifs obligatoires manquants, liste dans missing[] (diploma, identity). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## <a id="tag-emotions-personnelles"></a>Émotions personnelles

### `POST /api/me/emotions`

**Crée une émotion personnalisée**

Session praticien. L'émotion lui appartient et reste invisible aux autres praticiens ; son code est généré (« c_ » plus 8 caractères hexadécimaux) et son niveau d'intensité est non renseigné. Elle devient aussitôt disponible dans GET /api/vocabulary/emotions. Réponse 201 avec l'émotion.

operationId : `create_1`

Corps (`application/json`) : [CreateEmotionRequest](#schema-createemotionrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 201 | [EmotionView](#schema-emotionview) (*/*) | Émotion créée ; corps = émotion. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMOTION_LABEL_EXISTS : le libellé est déjà pris par une émotion globale ou par une émotion personnalisée du praticien. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, message} avec field = labelFr (obligatoire) ou family (obligatoire ou famille inconnue). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `PATCH /api/me/emotions/{code}`

**Renomme une émotion personnalisée**

Session praticien propriétaire de l'émotion. Seules ses émotions personnalisées actives sont modifiables : une émotion globale ou celle d'un autre praticien est introuvable. Seul le libellé français change ; le code reste stable. Réponse 200 avec l'émotion.

operationId : `rename_1`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `code` | path | string | oui | Code de l'émotion personnalisée (c_ suivi de 8 caractères hexadécimaux). |

Corps (`application/json`) : [RenameEmotionRequest](#schema-renameemotionrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [EmotionView](#schema-emotionview) (*/*) | Émotion renommée ; corps = émotion. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMOTION_NOT_FOUND : code inconnu, émotion globale ou émotion d'un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMOTION_INACTIVE : l'émotion a été fusionnée ; EMOTION_LABEL_EXISTS : le libellé est déjà pris par une autre émotion. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, message} avec field = labelFr (obligatoire). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/emotions/{code}/merge`

**Fusionne une émotion personnalisée dans une autre émotion**

Session praticien propriétaire de l'émotion source (personnalisée, active). Tous les ressentis qui la portent passent à l'émotion cible (le code d'origine est conservé pour l'annulation), la source devient inactive et disparaît de la liste des émotions. La fusion est annulable pendant 30 jours via POST /api/me/emotions/merges/{id}/undo (champ undoUntil). Réponse 200 avec la fusion.

operationId : `merge_1`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `code` | path | string | oui | Code de l'émotion personnalisée source, celle qui est absorbée. |

Corps (`application/json`) : [MergeEmotionRequest](#schema-mergeemotionrequest)

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [MergeView](#schema-mergeview) (*/*) | Fusion faite ; corps = fusion annulable. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMOTION_NOT_FOUND : émotion source inconnue, globale ou d'un autre praticien, ou émotion cible introuvable (inactive ou d'un autre praticien). |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMOTION_INACTIVE : l'émotion source a déjà été fusionnée. |
| 422 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | VALIDATION_FAILED : errors[] {field, message} avec field = targetCode (absent, ou identique à la source). |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

### `POST /api/me/emotions/merges/{id}/undo`

**Annule une fusion d'émotions dans les 30 jours**

Session praticien propriétaire de la fusion. Réactive l'émotion source et lui rend les ressentis réécrits par la fusion. Possible une seule fois et jusqu'à undoUntil (30 jours après la fusion). Aucun corps de requête. Réponse 200 avec la fusion, undoneAt renseigné.

operationId : `undo`

| Paramètre | Dans | Type | Requis | Description |
| --- | --- | --- | --- | --- |
| `id` | path | string (uuid) | oui | Identifiant de la fusion, lu dans le champ id de la réponse du merge. |

| Réponse | Contenu | Description |
| --- | --- | --- |
| 200 | [MergeView](#schema-mergeview) (*/*) | Fusion annulée ; corps = fusion avec undoneAt. |
| 401 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | UNAUTHENTICATED : aucune session valide (cookie absent, expiré ou révoqué). |
| 403 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | EMAIL_NOT_CONFIRMED : adresse e-mail du compte non confirmée. PRACTITIONER_ROLE_REQUIRED : compte administrateur, route réservée aux praticiens. |
| 404 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MERGE_NOT_FOUND : fusion inconnue ou appartenant à un autre praticien. |
| 409 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | MERGE_ALREADY_UNDONE : la fusion a déjà été annulée ; MERGE_UNDO_EXPIRED : le délai d'annulation de 30 jours est dépassé. |
| 429 | [ProblemDetail](#schema-problemdetail) (application/problem+json) | RATE_LIMITED : limite de débit atteinte (en-tête Retry-After et champ retryAfterSeconds, en secondes). |

## Schémas

### <a id="schema-accountdetaildto"></a>AccountDetailDto

Détail d'un compte : mêmes champs que dans la liste, plus l'historique des décisions et des recours.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appeals` | [AppealSummaryDto](#schema-appealsummarydto)[] | non | Recours déposés par le praticien, du plus récent au plus ancien. |
| `city` | string | non | Ville du cabinet ; null si aucune adresse n'a été renseignée. |
| `createdAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de création du compte. |
| `decisions` | [DecisionItemDto](#schema-decisionitemdto)[] | non | Décisions prises sur ce compte (vérification, suspension, réactivation, recours), de la plus récente à la plus ancienne. |
| `displayName` | string | non | Nom d'affichage. |
| `email` | string | non | Adresse e-mail de connexion. |
| `id` | string (uuid) | non | Identifiant du compte. |
| `lastLoginAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la dernière connexion ; null si le compte ne s'est jamais connecté. |
| `profession` | `psychologist` \| `psychiatrist` \| `coach` | non | Profession déclarée. |
| `purgeAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la purge planifiée du compte : 30 jours après le refus du dossier ; null sinon (effacée à la réactivation). |
| `role` | `practitioner` \| `admin` | non | Rôle du compte : practitioner ou admin. |
| `suspendedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la suspension ou du refus ; null si le compte n'est ni suspendu ni refusé (effacée à la réactivation). |
| `twoFactorEnabled` | boolean | non | Vrai si la double authentification est activée sur le compte. |
| `verification` | [AccountVerificationDto](#schema-accountverificationdto) | non | État de vérification du compte. |

### <a id="schema-accountexportrequest"></a>AccountExportRequest

Identifiants d'un compte refusé ou suspendu, qui n'a pas de session. Ignoré (et facultatif) quand le praticien est connecté ; obligatoire sinon (email et password REQUIRED).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `email` | string | non | Adresse e-mail du compte. Obligatoire sans session. |
| `otp` | string | non | Code de double authentification du compte. Absent : si la double authentification est active, la réponse 202 demande le code (otpRequired). |
| `password` | string | non | Mot de passe du compte. Obligatoire sans session. |

### <a id="schema-accountitemdto"></a>AccountItemDto

Compte d'un praticien ou d'un administrateur dans la liste d'administration.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `city` | string | non | Ville du cabinet ; null si aucune adresse n'a été renseignée. |
| `createdAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de création du compte. |
| `displayName` | string | non | Nom d'affichage. |
| `email` | string | non | Adresse e-mail de connexion. |
| `id` | string (uuid) | non | Identifiant du compte. |
| `lastLoginAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la dernière connexion ; null si le compte ne s'est jamais connecté. |
| `profession` | `psychologist` \| `psychiatrist` \| `coach` | non | Profession déclarée. |
| `purgeAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la purge planifiée du compte : 30 jours après le refus du dossier ; null sinon (effacée à la réactivation). |
| `role` | `practitioner` \| `admin` | non | Rôle du compte : practitioner ou admin. |
| `suspendedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la suspension ou du refus ; null si le compte n'est ni suspendu ni refusé (effacée à la réactivation). |
| `twoFactorEnabled` | boolean | non | Vrai si la double authentification est activée sur le compte. |
| `verification` | [AccountVerificationDto](#schema-accountverificationdto) | non | État de vérification du compte. |

### <a id="schema-accountlistdto"></a>AccountListDto

Page de comptes, triés du plus récemment créé au plus ancien, avec le nombre de comptes par statut.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `counts` | object | non | Nombre de comptes par statut, avec les clés approved, under_review, needs_more, suspended et rejected (0 si aucun). Calculé sur tous les comptes qui respectent q, role et profession, sans tenir compte du filtre status ni de la pagination, pour que les onglets restent justes. |
| `items` | [AccountItemDto](#schema-accountitemdto)[] | non | Comptes de la page. |
| `nextCursor` | string | non | Curseur opaque à renvoyer dans le paramètre cursor pour la page suivante ; null sur la dernière page. |
| `total` | integer (int64) | non | Nombre de comptes qui respectent les filtres, toutes pages confondues : avec limit, il donne le nombre de pages. |

### <a id="schema-accountverificationdto"></a>AccountVerificationDto

État de vérification d'un compte : statut, date d'entrée dans ce statut et retard de traitement.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `overdue` | boolean | non | Vrai si le dossier est under_review depuis plus de 2 jours ouvrés après sa soumission ; faux pour tout autre statut. |
| `since` | string (date-time) | non | Date-heure UTC (ISO 8601) d'entrée dans le statut courant : approbation pour approved, soumission pour under_review, suspension ou refus pour suspended, rejected et closed ; à défaut, dernière mise à jour du compte. |
| `status` | `email_pending` \| `docs_pending` \| `under_review` \| `approved` \| `needs_more` \| `rejected` \| `suspended` \| `closed` | non | Statut : email_pending (e-mail à confirmer), docs_pending (justificatifs à déposer), under_review (dossier soumis, en attente d'un administrateur), approved, needs_more (complément demandé), rejected (dossier refusé), suspended ou closed. |

### <a id="schema-activemedicationdto"></a>ActiveMedicationDto

Médicament en cours.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `dosage` | string | non | Dosage ; null si non saisi. |
| `entryId` | string (uuid) | non | Identifiant de l'entrée médicament. |
| `frequency` | string | non | Fréquence de prise ; null si non saisie. |
| `molecule` | string | non | Molécule. |
| `periodFrom` | string (date) | non | Début de la période de prise AAAA-MM-JJ ; null si non saisi. |
| `periodTo` | string (date) | non | Fin de la période de prise AAAA-MM-JJ ; null si non saisie (traitement en cours). |
| `prescriber` | string | non | Prescripteur ; null si non saisi. |
| `since` | string (date-time) | non | Début de l'entrée (occurred_from), UTC ISO 8601. |

### <a id="schema-activesessionresponse"></a>ActiveSessionResponse

Une session active du praticien (un appareil connecté).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `city` | string | non | Ville déduite de l'adresse IP. Non renseignée en V1 : aucune géolocalisation, toujours null. |
| `createdAt` | string (date-time) | non | Ouverture de la session (UTC). |
| `current` | boolean | non | Vrai pour la session qui porte cet appel ; une seule par réponse. |
| `device` | string | non | Appareil déduit de l'User-Agent à la connexion : navigateur et système, par exemple « Chrome · Windows » (jamais l'en-tête brut). null pour une session ouverte avant cette fonction ou dont l'en-tête n'est pas reconnu. |
| `expiresAt` | string (date-time) | non | Expiration de la session si elle n'est plus utilisée (UTC) : 12 h après le dernier appel, 30 jours avec « rester connecté » (G Q6). Chaque appel la repousse. |
| `id` | string (uuid) | non | Identifiant opaque de la session, à passer à POST /api/me/sessions/{id}/revoke. Ce n'est pas l'identifiant du cookie de session et il ne permet pas de s'authentifier. |
| `lastAccessAt` | string (date-time) | non | Dernier appel authentifié de la session (UTC). |

### <a id="schema-activesituationdto"></a>ActiveSituationDto

Situation en cours (occurred_to nul).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `averageIntensity` | number (double) | non | Moyenne des intensités (0 à 10, deux décimales) de ces ressentis ; null s'il n'y en a aucun. |
| `entryId` | string (uuid) | non | Identifiant de l'entrée situation. |
| `linkCount` | integer (int32) | non | Nombre de liens de la situation. |
| `linkedFeelingCount` | integer (int32) | non | Ressentis non archivés reliés par un lien accepté, dans un sens ou l'autre. |
| `since` | string (date-time) | non | Début de la situation (occurred_from), UTC ISO 8601. |
| `title` | string | non | Titre de la situation ; null si elle n'en a pas. |

### <a id="schema-actordto"></a>ActorDto

Administrateur auteur d'un événement du journal.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `displayName` | string | non | Nom d'affichage de l'administrateur. |
| `id` | string (uuid) | non | Identifiant de l'administrateur. |

### <a id="schema-address"></a>Address

Adresse du cabinet. Obligatoire (rue, code postal, ville) sauf si remoteOnly vaut true ; contrôlée par le service, erreurs par champ en 422 VALIDATION_FAILED.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `city` | string | non | Ville (100 caractères au maximum). |
| `postalCode` | string | non | Code postal français à 5 chiffres (POSTAL_CODE_INVALID sinon ; 20 caractères au maximum acceptés en entrée). |
| `street` | string | non | Numéro et nom de la rue (200 caractères au maximum). |

### <a id="schema-addressdto"></a>AddressDto

Adresse du cabinet. En lecture, chaque champ vaut null s'il n'est pas renseigné ; en écriture (PATCH /api/me/professional-info), un champ absent ou null est inchangé et une chaîne vide l'efface.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `city` | string | non | Ville (200 caractères au maximum) ; null si absente. |
| `postalCode` | string | non | Code postal (200 caractères au maximum) ; null si absent. |
| `street` | string | non | Numéro et nom de la rue (200 caractères au maximum) ; null si absent. |

### <a id="schema-adminaddressdto"></a>AdminAddressDto

Adresse professionnelle du praticien, telle que saisie dans son profil.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `city` | string | non | Ville ; null si non renseignée. |
| `postalCode` | string | non | Code postal ; null si non renseigné. |
| `street` | string | non | Numéro et nom de la rue ; null si non renseigné. |

### <a id="schema-admindecisiondto"></a>AdminDecisionDto

Décision enregistrée sur un dossier, avec le nouvel état de vérification.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `adminId` | string (uuid) | non | Identifiant de l'administrateur qui a décidé. |
| `checklist` | object | non | Liste de contrôle enregistrée ; objet vide s'il n'y en avait pas. |
| `decidedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la décision. |
| `id` | string (uuid) | non | Identifiant de la décision créée. |
| `internalNote` | string | non | Note interne enregistrée (blancs de bord retirés) ; null si absente. |
| `kind` | `approved` \| `needs_more` \| `rejected` | non | Issue enregistrée. |
| `messageToPractitioner` | string | non | Message au praticien enregistré (blancs de bord retirés) ; null si absent. |
| `verificationStatus` | `approved` \| `needs_more` \| `rejected` | non | État de vérification du compte après la décision : approved, needs_more ou rejected. |

### <a id="schema-admindocumentdto"></a>AdminDocumentDto

Justificatif du dossier de vérification d'un praticien. Le contenu ne s'ouvre que par une URL signée (getAdminDocumentUrl).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | string (uuid) | non | Identifiant du justificatif. |
| `issuer` | string | non | Organisme émetteur ; null si non renseigné. |
| `mime` | `application/pdf` \| `image/jpeg` \| `image/png` | non | Type MIME du fichier. |
| `purged` | boolean | non | Vrai si le fichier a été purgé (90 jours après la décision) : il n'est plus téléchargeable (410 ADMIN_DOCUMENT_PURGED), seules les métadonnées restent. |
| `reviewedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la dernière qualification ; null tant que le justificatif n'a pas été qualifié. |
| `reviewedStatus` | `pending` \| `conform` \| `non_conform` | non | Qualification par l'administration : pending (pas encore examiné), conform ou non_conform. |
| `sizeBytes` | integer (int32) | non | Taille du fichier en octets (10 Mo au plus). |
| `title` | string | non | Intitulé donné par le praticien. |
| `type` | `diploma` \| `registration` \| `certification` \| `professional_card` \| `identity` \| `other` | non | Nature de la pièce. |
| `uploadedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) du dépôt. |
| `year` | integer (int32) | non | Année d'obtention (1950 à 2100) ; null si non renseignée. |

### <a id="schema-adminsignedurldto"></a>AdminSignedUrlDto

URL signée et éphémère pour ouvrir un justificatif.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `expiresAt` | string (date-time) | non | Date-heure UTC (ISO 8601) d'expiration, 5 minutes après l'émission. |
| `url` | string | non | Chemin relatif de l'API (getAdminDocumentFile) avec exp et sig en paramètres de requête ; valable uniquement pour l'administrateur qui l'a demandée. |

### <a id="schema-agendawindowdto"></a>AgendaWindowDto

Rendez-vous du praticien qui chevauchent la fenêtre [from, to[, triés par début.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appointments` | [AppointmentDto](#schema-appointmentdto)[] | non | Rendez-vous dont le créneau chevauche la fenêtre (startsAt < to et endsAt > from), triés par startsAt. Annulés exclus sauf includeCancelled=true. |
| `busy` | object[] | non | Réservé aux indisponibilités externes (jalon ultérieur) : toujours vide dans cette version. |
| `from` | string (date-time) | non | Début de la fenêtre, inclus, date-heure ISO 8601 UTC. |
| `to` | string (date-time) | non | Fin de la fenêtre, exclue, date-heure ISO 8601 UTC. |

### <a id="schema-appealcreateddto"></a>AppealCreatedDto

Recours enregistré.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | string (uuid) | non | Identifiant du recours créé. |
| `status` | string | non | Statut du recours, toujours open à la création. |
| `submittedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) du dépôt. |

### <a id="schema-appealdecisionrequest"></a>AppealDecisionRequest

Décision d'un administrateur sur un recours ouvert.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `messageToPractitioner` | string | oui | Réponse transmise au praticien par e-mail, obligatoire (422 REQUIRED), 4000 caractères au plus (422 TOO_LONG). |
| `outcome` | `accepted` \| `dismissed` | oui | Issue : accepted (le compte est réactivé) ou dismissed (le compte reste inchangé). Autre valeur : 422 INVALID_OUTCOME. |

### <a id="schema-appealitemdto"></a>AppealItemDto

Recours vu par l'administration, avec la décision contestée et l'issue éventuelle.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `decisionAdminId` | string (uuid) | non | Administrateur auteur de la décision contestée ; il ne peut pas examiner le recours (409 APPEAL_SELF_REVIEW). |
| `decisionId` | string (uuid) | non | Identifiant de la décision contestée (dernier refus ou dernière suspension). |
| `decisionKind` | `rejected` \| `suspended` | non | Nature de la décision contestée : rejected (dossier refusé) ou suspended. |
| `id` | string (uuid) | non | Identifiant du recours. |
| `message` | string | non | Message du praticien (20 à 4000 caractères). |
| `outcome` | `accepted` \| `dismissed` | non | Issue : accepted (compte réactivé) ou dismissed (recours écarté) ; null tant que le recours est ouvert. |
| `practitionerDisplayName` | string | non | Nom d'affichage du praticien. |
| `practitionerId` | string (uuid) | non | Identifiant du praticien qui conteste. |
| `responseMessage` | string | non | Réponse de l'administrateur au praticien ; null tant que le recours est ouvert. |
| `reviewedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de l'examen ; null tant que le recours est ouvert. |
| `reviewedBy` | string (uuid) | non | Administrateur qui a examiné le recours ; null tant que le recours est ouvert. |
| `submittedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) du dépôt. |

### <a id="schema-appeallistdto"></a>AppealListDto

Page de recours.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `items` | [AppealItemDto](#schema-appealitemdto)[] | non | Recours de la page : du plus ancien au plus récent pour status=open, du plus récent au plus ancien pour decided et all. |
| `nextCursor` | string | non | Curseur opaque à renvoyer dans le paramètre cursor pour la page suivante ; null sur la dernière page. |

### <a id="schema-appealotprequireddto"></a>AppealOtpRequiredDto

Corps du 202 : le mot de passe est correct, la double authentification est active et le code est absent ; rien n'a été enregistré, renvoyer la demande avec otp.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `otpRequired` | boolean | non | Toujours vrai. |

### <a id="schema-appealrequest"></a>AppealRequest

Dépôt d'un recours par un praticien dont le compte est refusé ou suspendu. Public : le praticien s'identifie par son e-mail et son mot de passe dans le corps, car il n'a pas de session.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `email` | string | oui | Adresse e-mail du compte (insensible à la casse). |
| `message` | string | oui | Argumentaire du recours, de 20 à 4000 caractères après suppression des blancs de bord. Erreurs 422 : REQUIRED, TOO_SHORT, TOO_LONG. |
| `otp` | string | non | Code à usage unique de la double authentification (ou code de secours) ; obligatoire si la 2FA est active, sinon la réponse est 202 avec otpRequired. Facultatif sinon. |
| `password` | string | oui | Mot de passe du compte. |

### <a id="schema-appealsummarydto"></a>AppealSummaryDto

Résumé d'un recours déposé par le praticien, dans le détail de son compte.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `decisionId` | string (uuid) | non | Identifiant de la décision (refus ou suspension) contestée. |
| `id` | string (uuid) | non | Identifiant du recours. |
| `message` | string | non | Message du praticien (20 à 4000 caractères). |
| `outcome` | `accepted` \| `dismissed` | non | Issue : accepted (compte réactivé) ou dismissed (recours écarté) ; null tant que le recours est ouvert. |
| `responseMessage` | string | non | Réponse de l'administrateur au praticien ; null tant que le recours est ouvert. |
| `reviewedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de l'examen ; null tant que le recours est ouvert. |
| `submittedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) du dépôt du recours. |

### <a id="schema-appointmentcreateddto"></a>AppointmentCreatedDto

Rendez-vous créés et chevauchements signalés (jamais bloquants).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appointments` | [AppointmentDto](#schema-appointmentdto)[] | non | Rendez-vous créés, triés par début : un seul sans recurrence, sinon une occurrence par élément, de même seriesId. |
| `conflicts` | [ConflictDto](#schema-conflictdto)[] | non | Rendez-vous actifs du praticien qui chevauchent l'une des occurrences créées (occurrenceStartsAt dit laquelle) ; vide sinon. |

### <a id="schema-appointmentdefaultsdto"></a>AppointmentDefaultsDto

Valeurs à préremplir pour un nouveau rendez-vous de ce patient. durationMin et modality restent obligatoires à la création.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `durationMin` | integer (int32) | non | Durée en minutes : celle du suivi du patient, sinon la préférence sessions.defaultDurationMin du praticien, sinon 60. |
| `modality` | `in_person` \| `video` \| `phone` | non | Modalité : celle du suivi du patient si elle vaut in_person, video ou phone, sinon in_person. |
| `rhythm` | string | non | Rythme du suivi, texte libre affiché tel quel (« toutes les 2 semaines »). Null s'il n'est pas renseigné. |

### <a id="schema-appointmentdto"></a>AppointmentDto

Rendez-vous du praticien. Dates UTC ISO 8601.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `cancelReason` | string | non | Motif d'annulation. Null si aucun. |
| `cancelledAt` | string (date-time) | non | Instant d'annulation UTC. Null si le rendez-vous n'est pas annulé. |
| `createdAt` | string (date-time) | non | Instant de création UTC. |
| `durationMin` | integer (int32) | non | Durée en minutes (fin moins début). |
| `endsAt` | string (date-time) | non | Fin du rendez-vous, UTC ISO 8601. |
| `guest` | [GuestDto](#schema-guestdto) | non | Invité du rendez-vous (G Q60) : personne sans fiche patient. Null pour un rendez-vous patient. |
| `id` | string (uuid) | non | Identifiant du rendez-vous. |
| `modality` | `in_person` \| `video` \| `phone` | non | Modalité du rendez-vous. |
| `origin` | `practitioner` \| `online` | non | Origine (G Q74) : practitioner (posé par le praticien, seule valeur d'un rendez-vous créé par POST /api/appointments) ou online (demande en ligne d'un visiteur). Fixée par le serveur, jamais modifiable. |
| `patient` | [AppointmentPatientDto](#schema-appointmentpatientdto) | non | Patient du rendez-vous. Null pour un rendez-vous invité. |
| `planningNote` | string | non | Note de planification, visible seulement dans l'agenda. Null si aucune. |
| `seriesId` | string (uuid) | non | Série de répétition. Null pour un rendez-vous isolé. |
| `sessionEntryId` | string (uuid) | non | Séance rattachée (entrée de type session). Null sinon. |
| `startsAt` | string (date-time) | non | Début du rendez-vous, UTC ISO 8601. |
| `status` | `planned` \| `tentative` \| `cancelled` \| `done` | non | Statut : planned (planifié), tentative (à confirmer), cancelled (annulé), done (séance rattachée). |
| `updatedAt` | string (date-time) | non | Instant de dernière modification UTC. |

### <a id="schema-appointmentpatientdto"></a>AppointmentPatientDto

Patient du rendez-vous : identité affichée seulement, aucun contact.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `archived` | boolean | non | true si le patient est archivé. |
| `birthDate` | string (date) | non | Date de naissance (AAAA-MM-JJ). Null si inconnue. |
| `displayName` | string | non | Nom affiché du patient. |
| `id` | string (uuid) | non | Identifiant du patient. |

### <a id="schema-appointmentseriesdto"></a>AppointmentSeriesDto

Toutes les occurrences de la série du praticien, triées par début.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appointments` | [AppointmentDto](#schema-appointmentdto)[] | non | Occurrences de la série dans leur état final : les actives sont annulées, les terminées (done) et déjà annulées restent telles quelles. |

### <a id="schema-appointmentupdateddto"></a>AppointmentUpdatedDto

Rendez-vous modifié et chevauchements de son créneau (jamais bloquants).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appointment` | [AppointmentDto](#schema-appointmentdto) | non | Rendez-vous après modification. |
| `conflicts` | [ConflictDto](#schema-conflictdto)[] | non | Rendez-vous actifs du praticien qui chevauchent ; vide sinon. |

### <a id="schema-attachpatientrequest"></a>AttachPatientRequest

Rattachement d'un rendez-vous invité à un patient du praticien.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `includeSameGuest` | boolean | non | true pour rattacher aussi tous les autres rendez-vous invités non purgés du praticien ayant les mêmes nom, prénom et téléphone (casse et espaces ignorés). Défaut : false. |
| `patientId` | string (uuid) | oui | Patient du praticien, non archivé. Obligatoire. |

### <a id="schema-attachedappointmentsdto"></a>AttachedAppointmentsDto

Rendez-vous rattachés au patient, triés par début.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appointments` | [AppointmentDto](#schema-appointmentdto)[] | non | Le rendez-vous demandé et, avec includeSameGuest, les autres rendez-vous du même invité, dans leur état final (patient renseigné, guest null). |

### <a id="schema-billablesessiondto"></a>BillableSessionDto

Séance à facturer. Aucun texte clinique (ni titre, ni compte rendu). Montant en centimes d'euro entiers.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer (int32) | non | Tarif retenu pour cette séance, en centimes d'euro : 6000 = 60,00 €. Null quand rateSource vaut none (la séance ne peut pas entrer dans une facture). |
| `durationMin` | integer (int32) | non | Durée retenue à la clôture, en minutes. Null si inconnue. |
| `modality` | string | non | Modalité : in_person, video, phone ou email. |
| `occurredOn` | string (date) | non | Jour de la séance (AAAA-MM-JJ), au fuseau Europe/Paris. |
| `rateSource` | `session` \| `patient` \| `service` \| `none` | non | Origine du tarif de cette séance (G Q87) : session (montant fixé sur la séance), patient (tarif du patient), service (prix de la prestation retenue) ou none. |
| `serviceId` | string (uuid) | non | Prestation retenue : celle choisie pour la séance (PATCH), sinon la prestation par défaut. Null sans prestation. |
| `serviceLabel` | string | non | Libellé de la prestation retenue. Null sans prestation. |
| `sessionEntryId` | string (uuid) | non | Identifiant de la séance (entrée de type session). |

### <a id="schema-billablesessiongroupdto"></a>BillableSessionGroupDto

Séances à facturer d'un patient, par date.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `lastInvoice` | [BillingLastInvoiceDto](#schema-billinglastinvoicedto) | non | Dernière facture émise du patient ; null s'il n'en a pas. |
| `openDraftCount` | integer (int32) | non | Nombre de brouillons de facture en cours pour ce patient. |
| `patient` | [BillingPatientRefDto](#schema-billingpatientrefdto) | non | Patient du groupe. |
| `rate` | integer (int32) | non | Tarif commun du patient en centimes d'euro : son tarif, sinon le prix de la prestation par défaut. Null s'il n'y en a aucun. Ne tient pas compte d'un montant fixé sur une séance (voir amount et rateSource de chaque séance). |
| `rateSource` | `session` \| `patient` \| `service` \| `none` | non | session si au moins une séance du groupe a un montant fixé à la main ; sinon l'origine de rate : patient, service ou none (G Q87). |
| `sessions` | [BillableSessionDto](#schema-billablesessiondto)[] | non | Séances à facturer du patient, de la plus ancienne à la plus récente. |

### <a id="schema-billablesessionsdto"></a>BillableSessionsDto

Séances à facturer (état pending) du praticien, une entrée par patient, par nom affiché.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `dismissedCount` | integer (int64) | non | Nombre de séances écartées (« ne pas facturer ») des 90 derniers jours, pour le patient demandé s'il y en a un. |
| `groups` | [BillableSessionGroupDto](#schema-billablesessiongroupdto)[] | non | Groupes par patient, par nom affiché (sans tenir compte des accents). |

### <a id="schema-billingemailtemplatedto"></a>BillingEmailTemplateDto

Modèle d'e-mail : objet et message. Variables remplacées à l'envoi : {numéro}, {montant}, {reste dû}, {échéance}.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `body` | string | non | Message, 5 000 caractères au plus. |
| `subject` | string | non | Objet, 200 caractères au plus. |

### <a id="schema-billingemailtemplaterequest"></a>BillingEmailTemplateRequest

Modèle d'e-mail. Un objet ou un message absent, null ou vide reprend le texte par défaut de l'application.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `body` | string | non | Message, 5 000 caractères au plus. |
| `subject` | string | non | Objet, 200 caractères au plus, sur une seule ligne (INVALID_VALUE sinon). |

### <a id="schema-billingemailtemplatesdto"></a>BillingEmailTemplatesDto

Modèles d'e-mail du praticien. Sans modèle enregistré, le texte par défaut de l'application, en français.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `invoice` | [BillingEmailTemplateDto](#schema-billingemailtemplatedto) | non |  |
| `reminder` | [BillingEmailTemplateDto](#schema-billingemailtemplatedto) | non |  |

### <a id="schema-billingemailtemplatesrequest"></a>BillingEmailTemplatesRequest

Modèles d'e-mail : envoi d'une facture (invoice) et relance (reminder). Absent ou null : textes par défaut.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `invoice` | [BillingEmailTemplateRequest](#schema-billingemailtemplaterequest) | non |  |
| `reminder` | [BillingEmailTemplateRequest](#schema-billingemailtemplaterequest) | non |  |

### <a id="schema-billingibandeleterequest"></a>BillingIbanDeleteRequest

Mot de passe actuel du compte, exigé pour effacer l'IBAN.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `currentPassword` | string | oui | Mot de passe actuel du compte (403 PASSWORD_INVALID s'il est faux). |

### <a id="schema-billingibanrequest"></a>BillingIbanRequest

IBAN à enregistrer et mot de passe actuel du compte. L'IBAN est rangé chiffré, jamais renvoyé ; seuls ses quatre derniers caractères restent lisibles (ibanLast4).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `currentPassword` | string | oui | Mot de passe actuel du compte (403 PASSWORD_INVALID s'il est faux). |
| `iban` | string | oui | IBAN, espaces admis, lettres en majuscules ou minuscules ; format et clé mod 97 vérifiés (IBAN_INVALID). |

### <a id="schema-billingissueridentitydto"></a>BillingIssuerIdentityDto

Identité du praticien sur les factures, en lecture seule : elle vient du dossier professionnel et se modifie là-bas.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `name` | string | non | Nom affiché du praticien. |
| `professionalNumber` | string | non | Numéro professionnel (ADELI ou RPPS) ; null s'il n'est pas renseigné. |
| `title` | string | non | Titre tiré de la profession, en français comme sur la facture (Psychologue, Psychiatre, Coach). Null si la profession est inconnue. |

### <a id="schema-billinglastinvoicedto"></a>BillingLastInvoiceDto

Dernière facture émise du patient : numéro et date d'émission.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `issueDate` | string (date) | non | Date d'émission (AAAA-MM-JJ). |
| `number` | string | non | Numéro de la facture. |

### <a id="schema-billingnumberingdto"></a>BillingNumberingDto

Numérotation continue, sans trou, par nature et par année civile (Europe/Paris) : préfixe, année, numéro sur quatre chiffres. Aucun champ ne permet de choisir le prochain numéro.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `creditNotePrefix` | string | non | Préfixe des avoirs, 10 caractères au plus. |
| `invoicePrefix` | string | non | Préfixe des factures, 10 caractères au plus. |
| `locked` | boolean | non | Vrai dès qu'un numéro (facture ou avoir) a été attribué : les préfixes ne changent plus (409 NUMBERING_LOCKED). |
| `nextCreditNoteNumber` | string | non | Prochain numéro d'avoir de l'année en cours, à titre indicatif. |
| `nextInvoiceNumber` | string | non | Prochain numéro de facture de l'année en cours, à titre indicatif : il est attribué à l'émission. |

### <a id="schema-billingnumberingrequest"></a>BillingNumberingRequest

Préfixes de numérotation. Absent, null ou vide : préfixe par défaut (F, AV). Lettres et chiffres, tirets ou soulignés entre eux, 10 caractères au plus ; les deux préfixes diffèrent. Ils ne changent plus dès qu'un numéro a été attribué (409 NUMBERING_LOCKED).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `creditNotePrefix` | string | non | Préfixe des avoirs. |
| `invoicePrefix` | string | non | Préfixe des factures. |

### <a id="schema-billingpatientrefdto"></a>BillingPatientRefDto

Patient : identifiant, nom affiché et archivage. Aucune donnée clinique.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `archived` | boolean | non | Patient archivé : son groupe se lit sans être facturable (409). |
| `displayName` | string | non | Nom affiché du patient. |
| `id` | string (uuid) | non | Identifiant du patient. |

### <a id="schema-billingpaymentdto"></a>BillingPaymentDto

Paiement ou remboursement. Montant en centimes d'euro entiers.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer (int64) | non | Montant en centimes. |
| `cancelledAt` | string (date-time) | non | Instant d'annulation, ISO 8601 UTC. Null si le paiement vaut. |
| `id` | string (uuid) | non | Identifiant du paiement. |
| `invoiceId` | string (uuid) | non | Facture payée (ou avoir remboursé). |
| `invoiceNumber` | string | non | Numéro de la facture. |
| `kind` | `payment` \| `refund` | non | Nature : payment ou refund. |
| `mode` | string | non | Mode : cash, cheque, transfer, card ou other. |
| `note` | string | non | Note. Null sans note. |
| `receivedOn` | string (date) | non | Date de réception (AAAA-MM-JJ). |
| `reference` | string | non | Référence (numéro de chèque…). Null sans référence. |

### <a id="schema-billingpaymenttermsdto"></a>BillingPaymentTermsDto

Modalités de règlement proposées par défaut sur chaque facture.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `acceptedModes` | string[] | non | Modes de paiement acceptés, sans doublon, parmi transfer, cheque, cash, card, other. |
| `chequePayee` | string | non | Ordre des chèques, 120 caractères au plus ; null si non renseigné. |
| `dueTerm` | `on_receipt` \| `days_15` \| `days_30` | non | Échéance par défaut : on_receipt (à réception), days_15, days_30 (jours après l'émission). |
| `ibanLast4` | string | non | Quatre derniers caractères de l'IBAN enregistré, null sans IBAN. L'IBAN entier n'est jamais renvoyé. |
| `showBankDetails` | boolean | non | Afficher les coordonnées bancaires sur les factures. |

### <a id="schema-billingpaymenttermsrequest"></a>BillingPaymentTermsRequest

Modalités de règlement. Un champ absent ou null prend sa valeur par défaut : dueTerm on_receipt, acceptedModes [transfer, cheque, cash], showBankDetails false, chequePayee effacé.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `acceptedModes` | string[] | non | Modes acceptés, au moins un, parmi transfer, cheque, cash, card, other (INVALID_VALUE sinon) ; les doublons sont retirés. |
| `chequePayee` | string | non | Ordre des chèques, 120 caractères au plus. |
| `dueTerm` | `on_receipt` \| `days_15` \| `days_30` | non | on_receipt, days_15 ou days_30 (INVALID_VALUE sinon). |
| `showBankDetails` | boolean | non | Afficher les coordonnées bancaires sur les factures. |

### <a id="schema-billingprofiledto"></a>BillingProfileDto

Profil de facturation d'un patient. Tous les champs sont null tant que rien n'est enregistré.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `addressLines` | string | non | Adresse de facturation, lignes séparées par des sauts de ligne. |
| `rate` | integer (int32) | non | Tarif du patient en centimes d'euro (entier strictement positif) : 5500 = 55,00 €. Null : le tarif vient de la prestation par défaut (G Q87). |
| `thirdPartyAddress` | string | non | Adresse du tiers. |
| `thirdPartyName` | string | non | Nom du tiers à qui adresser la facture. |

### <a id="schema-billingprofilerequest"></a>BillingProfileRequest

Profil de facturation complet : remplace l'existant ; un champ absent, null ou vide est effacé. Montant en centimes d'euro entiers : un nombre décimal est refusé (INVALID_FORMAT). Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `addressLines` | string | non | Adresse de facturation, 300 caractères au plus. |
| `rate` | integer (int32) | non | Tarif en centimes d'euro, entier strictement positif ; null l'efface. |
| `thirdPartyAddress` | string | non | Adresse du tiers, 300 caractères au plus. |
| `thirdPartyName` | string | non | Nom du tiers, 200 caractères au plus. |

### <a id="schema-billingservicedto"></a>BillingServiceDto

Prestation du praticien. Montant en centimes d'euro entiers.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `durationMin` | integer (int32) | non | Durée en minutes, de 1 à 600. Null si non précisée. |
| `id` | string (uuid) | non | Identifiant de la prestation. |
| `isDefault` | boolean | non | Prestation par défaut : son prix sert de tarif quand ni la séance ni le patient n'en ont (G Q87). Une seule par praticien. |
| `label` | string | non | Libellé, 120 caractères au plus. |
| `price` | integer (int32) | non | Prix en centimes d'euro (entier strictement positif) : 6000 = 60,00 €. Hors taxes si le praticien est assujetti à la TVA. |

### <a id="schema-billingservicesdto"></a>BillingServicesDto

Prestations non archivées du praticien : la prestation par défaut d'abord, puis par libellé.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `services` | [BillingServiceDto](#schema-billingservicedto)[] | non | Prestations, 50 au plus. |

### <a id="schema-billingsettingsdto"></a>BillingSettingsDto

Réglages de facturation du praticien. Ils existent toujours : sans réglages enregistrés, valeurs par défaut, adresse et e-mail proposés depuis le dossier professionnel.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `addressLines` | string | non | Adresse du cabinet sur les factures, lignes séparées par des sauts de ligne. Tant qu'elle n'est pas enregistrée, adresse du dossier professionnel proposée (null s'il n'en a pas). |
| `displayEmail` | string | non | E-mail affiché sur les factures. Tant qu'il n'est pas enregistré, e-mail du compte proposé. |
| `displayPhone` | string | non | Téléphone affiché, facultatif ; null s'il n'est pas renseigné. |
| `emailTemplates` | [BillingEmailTemplatesDto](#schema-billingemailtemplatesdto) | non |  |
| `footerNote` | string | non | Mention au bas de chaque facture, 500 caractères au plus ; null sinon. |
| `identity` | [BillingIssuerIdentityDto](#schema-billingissueridentitydto) | non |  |
| `missing` | string[] | non | Ce qui empêche d'émettre une facture, dans cet ordre : siret (absent), addressLines (aucune adresse, ni enregistrée ni proposée), service (aucune prestation active). Vide quand tout est prêt. |
| `numbering` | [BillingNumberingDto](#schema-billingnumberingdto) | non |  |
| `payment` | [BillingPaymentTermsDto](#schema-billingpaymenttermsdto) | non |  |
| `siret` | string | non | SIRET, 14 chiffres ; null s'il n'est pas renseigné. |
| `vat` | [BillingVatDto](#schema-billingvatdto) | non |  |

### <a id="schema-billingsettingsrequest"></a>BillingSettingsRequest

Réglages complets : remplacent l'existant. Un texte absent, null ou vide est effacé ; un bloc absent ou null (vat, numbering, payment, emailTemplates) prend ses valeurs par défaut. Les champs en lecture seule de la réponse (identity, vat.mention, numbering.nextInvoiceNumber, numbering.nextCreditNoteNumber, numbering.locked, payment.ibanLast4, missing) et tout autre champ sont refusés (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `addressLines` | string | non | Adresse du cabinet, 300 caractères au plus. |
| `displayEmail` | string | non | E-mail affiché (INVALID_VALUE s'il est mal formé). |
| `displayPhone` | string | non | Téléphone affiché : chiffres, espaces, +, parenthèses, points et tirets. |
| `emailTemplates` | [BillingEmailTemplatesRequest](#schema-billingemailtemplatesrequest) | non |  |
| `footerNote` | string | non | Mention au bas de chaque facture, 500 caractères au plus. |
| `numbering` | [BillingNumberingRequest](#schema-billingnumberingrequest) | non |  |
| `payment` | [BillingPaymentTermsRequest](#schema-billingpaymenttermsrequest) | non |  |
| `siret` | string | non | SIRET : 14 chiffres dont la clé de Luhn (SIRET_INVALID sinon) ; les espaces sont retirés. |
| `vat` | [BillingVatRequest](#schema-billingvatrequest) | non |  |

### <a id="schema-billingsummarydto"></a>BillingSummaryDto

Chiffres de la facturation au jour de Europe/Paris. Montants en centimes d'euro entiers.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `billableAmount` | integer (int64) | non | Somme des tarifs des séances à facturer qui en ont un. |
| `billableCount` | integer (int32) | non | Nombre de séances à facturer. |
| `billableWithoutRate` | integer (int32) | non | Nombre de séances à facturer sans tarif. |
| `collected` | integer (int64) | non | Encaissé dans le mois : paiements non annulés reçus ce mois, remboursements déduits. |
| `month` | string | non | Mois courant (AAAA-MM), celui de collected. |
| `oldestOverdueDays` | integer (int32) | non | Jours de retard de la plus ancienne échéance dépassée. Null sans facture en retard. |
| `outstanding` | integer (int64) | non | Somme des restes dus des factures émises. |
| `outstandingCount` | integer (int32) | non | Nombre de factures émises avec un reste dû. |
| `overdue` | integer (int64) | non | Somme des restes dus des factures en retard. |
| `overdueCount` | integer (int32) | non | Nombre de factures en retard. |
| `paymentCount` | integer (int32) | non | Nombre de paiements non annulés reçus dans le mois. |

### <a id="schema-billingvatdto"></a>BillingVatDto

Régime de TVA et mention portée sur chaque facture (G Q92).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `mention` | string | non | Mention légale du régime, fournie par l'application et toujours en français, quelle que soit la langue servie : ce n'est pas un champ libre. health_exempt : « TVA non applicable, article 261-4-1° du Code général des impôts » ; franchise : « TVA non applicable, article 293 B du Code général des impôts » ; null en régime liable (aucune mention d'exonération). |
| `rateBp` | integer (int32) | non | Taux de TVA en points de base (2000 = 20 %), de 0 à 10000. Renseigné en régime liable seulement, null sinon. |
| `regime` | `health_exempt` \| `franchise` \| `liable` | non | Régime : health_exempt (exonérée, soins à la personne), franchise (franchise en base) ou liable (assujettie : prix hors taxes, la facture montre HT, TVA, TTC). |
| `vatNumber` | string | non | Numéro de TVA intracommunautaire, en régime liable seulement, null sinon. |

### <a id="schema-billingvatrequest"></a>BillingVatRequest

Régime de TVA. Absent ou null : health_exempt. En régime liable, rateBp (VAT_RATE_REQUIRED) et vatNumber (VAT_NUMBER_REQUIRED) sont obligatoires ; hors régime liable, ils sont ignorés et effacés.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `rateBp` | integer (int32) | non | Taux en points de base, de 0 à 10000 (2000 = 20 %). |
| `regime` | `health_exempt` \| `franchise` \| `liable` | non | health_exempt, franchise ou liable (INVALID_VALUE sinon). |
| `vatNumber` | string | non | Numéro de TVA intracommunautaire : deux lettres de pays puis 2 à 18 caractères alphanumériques, 20 au plus ; espaces retirés, lettres en majuscules. |

### <a id="schema-bookingrequestsdto"></a>BookingRequestsDto

Demandes de rendez-vous en ligne en attente de réponse (G Q74) : rendez-vous à confirmer nés d'une demande en ligne, à venir.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appointments` | [AppointmentDto](#schema-appointmentdto)[] | non | Rendez-vous du praticien courant d'origine online au statut tentative qui commencent au plus tôt maintenant, triés par début, 100 au plus. |

### <a id="schema-bookingtokenrequest"></a>BookingTokenRequest

Jeton reçu par e-mail : lien de vérification (/rendez-vous/confirmer/{jeton}) ou lien de gestion (/rendez-vous/gerer/{jeton}). Toujours envoyé dans le corps, jamais dans l'URL de l'API.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `token` | string | oui | Jeton tel qu'il figure dans le lien, 200 caractères au plus. Obligatoire. |

### <a id="schema-bookingwindow"></a>BookingWindow

Plage hebdomadaire de prise de rendez-vous en ligne : exactement les trois champs day, start et end (champ manquant ou inconnu : 422 INVALID_VALUE sur booking.windows). end est strictement après start.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `day` | integer (int32) | non | Jour de la semaine : entier de 1 (lundi) à 7 (dimanche). |
| `end` | string | non | Fin de la plage, exclue, au format HH:mm (00:00 à 23:55), minutes multiples de 5, strictement après start. |
| `start` | string | non | Début de la plage, heure locale du fuseau booking.timezone, au format HH:mm (00:00 à 23:55), minutes multiples de 5. |

### <a id="schema-cancelappointmentrequest"></a>CancelAppointmentRequest

Annulation d'un rendez-vous. Le corps est facultatif.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `reason` | string | non | Motif d'annulation, 500 caractères au plus. Facultatif. |

### <a id="schema-card"></a>Card

Fiche résumée d'un praticien publié dans les résultats de recherche (sans coordonnées).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `audiences` | string[] | non | Codes de publics accueillis (référentiel GET /api/vocabulary/directory). Liste vide si aucun. |
| `availability` | `accepting` \| `waitlist` \| `closed` \| `unknown` | non | Disponibilité : accepting (accepte de nouveaux patients), waitlist (liste d'attente), closed (complet), unknown (non renseignée). |
| `bioExcerpt` | string | non | Début de la présentation, 200 caractères au plus, coupé au dernier mot et suivi de « … » s'il est tronqué ; null si le praticien n'en a pas. |
| `city` | string | non | Ville ; null si non renseignée. |
| `displayName` | string | non | Nom affiché. |
| `distanceKm` | number (double) | non | Distance en kilomètres au point lat/lng de la recherche, arrondie au dixième ; null sans lat et lng. |
| `languages` | string[] | non | Langues de consultation, codes ISO 639-1. Liste vide si aucune. |
| `modalities` | string[] | non | Modalités de consultation : in_person, video, home. Liste vide si aucune. |
| `photoUrl` | string | non | URL de la photo ; null (aucune route publique ne sert encore les photos). |
| `profession` | string | non | Profession : psychologist, psychiatrist ou coach. |
| `slug` | string | non | Adresse publique du praticien, à passer à la fiche détaillée. |
| `specialties` | string[] | non | Codes de spécialités (référentiel GET /api/vocabulary/directory). Liste vide si aucune. |
| `titleLabel` | string | non | Intitulé libre affiché sous le nom ; null si vide. |
| `verified` | boolean | non | true si le dossier du praticien est approuvé par l'administration (badge vérifié). |

### <a id="schema-changelinktyperequest"></a>ChangeLinkTypeRequest

Nouveau type d'un lien existant ; les extrémités ne changent pas.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `linkType` | string | oui | Code du nouveau type de lien, parmi ceux de GET /api/vocabulary/link-types (un type retiré, caused_by, follows ou part_of, est refusé : 422 UNKNOWN_LINK_TYPE) ; il doit être autorisé pour le couple de types des deux entrées et différent du type actuel (sinon 409 LINK_EXISTS). |

### <a id="schema-closesessionrequest"></a>CloseSessionRequest

Clôture d'une séance ouverte. authorType et submissionId sont refusés (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `durationMin` | integer (int32) | non | Durée de la séance en minutes, de 1 à 600 (OUT_OF_RANGE sinon). Absente : la durée par défaut du praticien, sinon 60 minutes. |
| `summary` | string | non | Compte rendu de la séance, texte libre. Vide ou absent : aucun compte rendu. |

### <a id="schema-conflictdto"></a>ConflictDto

Rendez-vous actif (planned ou tentative) du praticien qui chevauche le créneau : un avertissement, jamais un refus.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appointmentId` | string (uuid) | non | Identifiant du rendez-vous chevauché. |
| `endsAt` | string (date-time) | non | Fin du rendez-vous chevauché, UTC ISO 8601. |
| `occurrenceStartsAt` | string (date-time) | non | Début, UTC ISO 8601, du créneau demandé que ce rendez-vous chevauche : l'occurrence concernée pour une série, sinon le début du rendez-vous créé ou déplacé, ou from pour freebusy. |
| `patientDisplayName` | string | non | Nom affiché du patient du rendez-vous chevauché ; pour un invité (G Q60), « Prénom Nom » (le nom seul sans prénom), ou « Invité purgé » après la purge. |
| `startsAt` | string (date-time) | non | Début du rendez-vous chevauché, UTC ISO 8601. |

### <a id="schema-consents"></a>Consents

Consentements obligatoires à l'inscription : les deux doivent valoir true (422 INVALID_FIELD sinon). Ils sont consignés dans le journal de sécurité.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `privacy` | boolean | oui | Acceptation de la politique de confidentialité ; true exigé. |
| `terms` | boolean | oui | Acceptation des conditions générales d'utilisation ; true exigé. |

### <a id="schema-contactdto"></a>ContactDto

Coordonnées professionnelles du praticien, vues par l'administration.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `address` | [AdminAddressDto](#schema-adminaddressdto) | non | Adresse du cabinet ; ses champs sont null si non renseignés. |
| `phone` | string | non | Téléphone professionnel ; null si non renseigné. |
| `professionalNumber` | string | non | Numéro professionnel (RPPS, ADELI ou équivalent) ; null si non renseigné. |
| `remoteOnly` | boolean | non | Vrai si le praticien exerce uniquement à distance. |

### <a id="schema-createappointmentrequest"></a>CreateAppointmentRequest

Création d'un rendez-vous, ou d'une série si recurrence est présent. Exactement un de patientId et guest : aucun, 422 REQUIRED sur patientId ; les deux, 422 INVALID_VALUE sur guest. status, practitionerId, tenantId, sessionEntryId, authorType et submissionId sont refusés (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `durationMin` | integer (int32) | oui | Durée en minutes, de 5 à 600. Obligatoire. |
| `guest` | [GuestRequest](#schema-guestrequest) | non | Invité : personne qui n'a pas encore de fiche patient (G Q60). Exclusif de patientId ; recopié sur chaque occurrence d'une série. |
| `modality` | `in_person` \| `video` \| `phone` | oui | Modalité. Obligatoire. |
| `patientId` | string (uuid) | non | Patient du praticien, non archivé. Obligatoire sauf pour un rendez-vous invité (guest). |
| `planningNote` | string | non | Note de planification, 2 000 caractères au plus. Facultative. |
| `recurrence` | [RecurrenceRequest](#schema-recurrencerequest) | non | Répétition (G Q55) : une ligne par occurrence, même seriesId, même statut, même note. Absente : un seul rendez-vous. |
| `startsAt` | string (date-time) | oui | Début du rendez-vous, UTC ISO 8601. Obligatoire. |
| `tentative` | boolean | non | true pour « À confirmer » (statut tentative, appliqué à toutes les occurrences). Défaut : false. |
| `tz` | string | non | Fuseau IANA dans lequel les occurrences d'une série gardent la même heure locale et dans lequel until est lu (INVALID_VALUE si inconnu). Défaut : Europe/Paris. |

### <a id="schema-createbillingservicerequest"></a>CreateBillingServiceRequest

Nouvelle prestation. Montant en centimes d'euro entiers : un nombre décimal est refusé (INVALID_FORMAT). Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `durationMin` | integer (int32) | non | Durée en minutes, de 1 à 600, facultative. |
| `isDefault` | boolean | non | Devient la prestation par défaut (retire le défaut de l'autre). Facultatif : la première prestation créée devient la prestation par défaut de toute façon. |
| `label` | string | oui | Libellé, obligatoire, 120 caractères au plus. |
| `price` | integer (int32) | oui | Prix en centimes d'euro, entier strictement positif : 6000 = 60,00 €. |

### <a id="schema-createbookingrequest"></a>CreateBookingRequest

Demande de rendez-vous en ligne (G Q72). Aucun champ libre : ni motif, ni message. La demande n'est rattachée à aucun dossier ; rien n'entre dans l'agenda avant la vérification de l'e-mail.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `consent` | boolean | oui | Consentement du demandeur au traitement de sa demande ; doit valoir true (422 INVALID_VALUE sinon, REQUIRED s'il manque). |
| `email` | string (email) | oui | E-mail, 320 caractères au plus (OUT_OF_RANGE sinon) : une seule @, au moins un point après elle, aucun espace (INVALID_FORMAT sinon). Obligatoire : le lien de vérification y est envoyé. |
| `firstName` | string | oui | Prénom, 100 caractères au plus. Obligatoire. |
| `formShownAt` | string (date-time) | oui | Instant d'affichage du formulaire, ISO 8601 UTC. Obligatoire. Une demande envoyée moins de 3 secondes après cet instant, ou dont l'instant est plus de 5 minutes dans le futur, est ignorée en silence (202 sans ligne ni e-mail). Jusqu'à 5 minutes dans le futur (horloge du client en avance), la demande est acceptée. |
| `lastName` | string | oui | Nom, 100 caractères au plus. Obligatoire. |
| `locale` | `fr` \| `en` \| `ar` | non | Langue des e-mails envoyés au demandeur. Défaut : fr. |
| `modality` | `in_person` \| `video` \| `phone` | oui | Modalité, parmi celles que le praticien offre (409 SLOT_NOT_AVAILABLE sinon). Obligatoire. |
| `phone` | string | non | Téléphone, facultatif, 30 caractères au plus : chiffres, espaces, +, point, tiret, parenthèses, au moins un chiffre (INVALID_FORMAT sinon) ; chaîne vide : aucun téléphone. |
| `startsAt` | string (date-time) | oui | Début du créneau choisi, instant UTC ISO 8601 : exactement le startsAt d'un créneau offert (GET …/slots). Obligatoire. |
| `website` | string | non | Piège anti-spam (honeypot) : champ caché du formulaire, à laisser vide ; rempli, la demande est ignorée en silence (202 sans ligne ni e-mail). |

### <a id="schema-createcreditnoterequest"></a>CreateCreditNoteRequest

Avoir sur une facture émise : portée, lignes annulées, motif et numéro attendu. Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `expectedNumber` | string | oui | Numéro d'avoir que le praticien a vu (numbering.nextCreditNoteNumber des réglages). S'il n'est plus le suivant de la suite : 409 CREDIT_NOTE_NUMBER_CHANGED, rien n'est émis. |
| `lineIds` | string (uuid)[] | non | Portée lines : identifiants des lignes de la facture à annuler (1 à 300, sans doublon, aucune déjà créditée). Portée full : absent, null ou vide. |
| `reasonCode` | `session_cancelled` \| `wrong_amount` \| `wrong_recipient` \| `other` | oui | Motif : session_cancelled (séance annulée), wrong_amount (montant erroné), wrong_recipient (erreur de destinataire), other (reasonText obligatoire). |
| `reasonText` | string | non | Texte du motif, imprimé sur l'avoir, 300 caractères au plus ; obligatoire avec other (REASON_TEXT_REQUIRED). |
| `scope` | `full` \| `lines` | oui | full : toutes les lignes encore non créditées ; lines : les lignes de lineIds, entières. |

### <a id="schema-createemotionrequest"></a>CreateEmotionRequest

Création d'une émotion personnalisée.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `family` | `joy` \| `trust` \| `fear` \| `surprise` \| `sadness` \| `disgust` \| `anger` \| `anticipation` | oui | Famille de la roue de Plutchik où ranger l'émotion ; obligatoire. |
| `labelFr` | string | oui | Libellé français ; obligatoire, non vide. Doit être distinct, sans casse ni accents, de tout libellé d'émotion globale et de ses autres émotions personnalisées (409 EMOTION_LABEL_EXISTS sinon). |

### <a id="schema-createentryrequest"></a>CreateEntryRequest

Création d'une entrée. Champs minimaux par type : note = body ; event = title ; situation = title et occurred.from ; feeling = feeling.emotionCode et feeling.intensity ; medication = medication.molecule ; session = session.modality. Un bloc de détail d'un autre type est refusé (DETAIL_NOT_ALLOWED). authorType et submissionId sont refusés (UNKNOWN_FIELD). Un corps de type session démarre une séance (une seule ouverte à la fois).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `body` | string | non | Texte (obligatoire pour note). Refusé pour une séance (NOT_ALLOWED_ON_CREATE) : le compte rendu se donne à la clôture. |
| `feeling` | [EntryFeelingRequest](#schema-entryfeelingrequest) | non | Détail du ressenti, pour le type feeling uniquement. |
| `links` | [EntryLinkRequest](#schema-entrylinkrequest)[] | non | Liens à poser avec l'entrée, 20 au plus (OUT_OF_RANGE au-delà), tout ou rien : un lien refusé annule la création. Refusé pour une séance (NOT_ALLOWED_ON_CREATE). |
| `medication` | [EntryMedicationRequest](#schema-entrymedicationrequest) | non | Détail du médicament, pour le type medication uniquement. |
| `occurred` | [EntryOccurredRequest](#schema-entryoccurredrequest) | non | Moment auquel l'entrée a eu lieu. Absent : l'instant de saisie (obligatoire pour une situation). |
| `session` | [EntrySessionRequest](#schema-entrysessionrequest) | non | Détail de la séance, pour le type session uniquement. |
| `sessionId` | string (uuid) | non | Séance de rattachement, qui doit être une séance de ce patient (SESSION_INVALID sinon). Absent : la séance courante du patient (SESSION_REQUIRED s'il n'en a aucune). Interdit pour une séance (SESSION_NOT_ALLOWED). |
| `status` | `draft` \| `final` | non | Statut : draft ou final (défaut final). Autre valeur : INVALID_VALUE. Ignoré pour une séance, toujours finale. |
| `tags` | string[] | non | Libellés de tags existants du praticien (UNKNOWN_TAG sur tags[i] sinon). Refusé pour une séance (NOT_ALLOWED_ON_CREATE). |
| `title` | string | non | Titre (obligatoire pour event et situation). Refusé pour une séance (NOT_ALLOWED_ON_CREATE). |
| `type` | `note` \| `event` \| `situation` \| `feeling` \| `session` \| `medication` | oui | Type de l'entrée. Obligatoire (REQUIRED). |
| `visibility` | `private` \| `clinical` | non | Visibilité : private ou clinical (défaut clinical). Autre valeur : INVALID_VALUE. |

### <a id="schema-createinvoicebatchrequest"></a>CreateInvoiceBatchRequest

Séances à facturer, de 1 à 200, sans doublon : un brouillon par patient, tout ou rien. Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `sessionEntryIds` | string (uuid)[] | oui | Séances à facturer, de 1 à 200, sans doublon. |

### <a id="schema-createinvoicerequest"></a>CreateInvoiceRequest

Nouveau brouillon : une ligne par séance de sessionEntryIds (désignation sans texte clinique, tarif de la séance), par date, puis les lignes données dans leur ordre. Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `lines` | [InvoiceLineRequest](#schema-invoicelinerequest)[] | non | Lignes à ajouter après les séances : 100 lignes libres au plus. Facultatif. |
| `patientId` | string (uuid) | oui | Patient de la facture. |
| `sessionEntryIds` | string (uuid)[] | non | Séances à facturer, 200 au plus, sans doublon : séances closes du patient, à facturer ou écartées. Facultatif. |

### <a id="schema-createlinkrequest"></a>CreateLinkRequest

Lien à poser entre l'entrée de l'URL et une autre entrée du même patient. La provenance (manual) et le statut (accepted) ne s'envoient pas.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `direction` | `outgoing` \| `incoming` | non | Place de l'entrée de l'URL dans le lien : outgoing = elle est la source et targetId la cible ; incoming = targetId est la source et elle est la cible. Défaut : outgoing. |
| `linkType` | string | oui | Code du type de lien, parmi ceux de GET /api/vocabulary/link-types : triggers, treats, worsens, relieves ou co_occurs. Un type retiré (caused_by, follows, part_of, G Q112) est refusé : 422 UNKNOWN_LINK_TYPE. Le type doit être autorisé pour le couple (type de l'entrée source, type de l'entrée cible). |
| `rationale` | string | non | Justification libre du lien, 500 caractères au plus ; espaces de début et de fin retirés, vide traité comme absent. Optionnelle. |
| `targetId` | string (uuid) | oui | Identifiant de l'autre entrée à lier ; elle doit être du même patient, non archivée et différente de l'entrée de l'URL. |

### <a id="schema-createpatientprofileitemrequest"></a>CreatePatientProfileItemRequest

Ajout d'une information au Profil 360. La période (periodLabel, periodYear) n'est admise que dans la rubrique history (422 INVALID_VALUE sinon). Les espaces de bord sont retirés ; toute autre clé est refusée (422 UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `category` | `history` \| `family` \| `health` \| `values_goals` | oui | Rubrique : history = Histoire et souvenirs, family = Famille et entourage, health = Santé et antécédents, values_goals = Valeurs et projets. Obligatoire (422 REQUIRED) ; autre valeur : 422 INVALID_VALUE. |
| `detail` | string | non | Seconde ligne facultative (précision, citation), 2 000 caractères au plus (422 OUT_OF_RANGE). |
| `periodLabel` | string | non | history seulement : période libre, affichée telle quelle (« Enfance », « Vers 2000 », « 2002 – 2009 »), 60 caractères au plus (422 OUT_OF_RANGE). |
| `periodYear` | integer (int32) | non | history seulement : année qui ne sert qu'à trier le fil chronologique, de 1900 à 2100 (422 OUT_OF_RANGE). |
| `title` | string | oui | L'information elle-même : obligatoire, non vide (422 REQUIRED), 200 caractères au plus après retrait des espaces de bord (422 OUT_OF_RANGE). |

### <a id="schema-createpatientrequest"></a>CreatePatientRequest

Création d'un patient dans le cabinet du praticien connecté.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `birthDate` | string (date) | non | Date de naissance AAAA-MM-JJ ; doit être passée et de moins de 120 ans (422 INVALID_DATE sinon). |
| `context` | object | non | Contexte de vie : objet JSON libre ; null = objet vide. |
| `displayName` | string | oui | Nom affiché ; obligatoire (422 REQUIRED), non vide après suppression des espaces, 120 caractères au plus (422 TOO_LONG). |
| `email` | string | non | Adresse e-mail, texte libre ; vide ou null = non renseignée. |
| `firstName` | string | non | Prénom ; vide ou null = non renseigné ; 120 caractères au plus (422 TOO_LONG). |
| `flags` | [FlagRequest](#schema-flagrequest)[] | non | Drapeaux à poser dès la création ; un seul par nature (409 FLAG_ALREADY_ACTIVE sinon) ; null = aucun. |
| `followUp` | object | non | Cadre du suivi : objet JSON libre ; null = objet vide. |
| `lastName` | string | non | Nom de famille ; vide ou null = non renseigné ; 120 caractères au plus (422 TOO_LONG). |
| `phone` | string | non | Téléphone, texte libre ; vide ou null = non renseigné. |
| `pronoun` | `elle` \| `il` \| `iel` \| `neutre` | non | Pronom d'adresse : elle, il, iel ou neutre (422 INVALID_VALUE sinon). La casse et les espaces de bord sont tolérés ("Elle" est accepté) ; la valeur est enregistrée en minuscules. Vide ou null = non renseigné. |
| `tags` | string[] | non | Libellés de tags existants à associer (mêmes règles que PUT /api/patients/{id}/tags) ; null = aucun. |

### <a id="schema-createrequest"></a>CreateRequest

Nouvelle entrée du vocabulaire de l'annuaire (spécialité ou public).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | oui | Code stable de l'entrée, unique pour le type : commence par une lettre minuscule, puis minuscules, chiffres et underscores, 2 à 40 caractères. Ne change plus ensuite. |
| `kind` | `specialty` \| `audience` | oui | Type de l'entrée : specialty (spécialité) ou audience (public). |
| `labelAr` | string | non | Libellé arabe, 120 caractères au plus ; vide ou absent : pas de libellé arabe. |
| `labelEn` | string | non | Libellé anglais, 120 caractères au plus ; vide ou absent : pas de libellé anglais. |
| `labelFr` | string | oui | Libellé français, 120 caractères au plus. |
| `sortOrder` | integer (int32) | non | Rang d'affichage dans le type, de 0 à 32767 ; absent : après le dernier du type. |

### <a id="schema-decisiondto"></a>DecisionDto

Décision de l'administration accompagnée d'un message au praticien. La note interne de l'administrateur n'est jamais exposée.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `decidedAt` | string (date-time) | non | Date-heure de la décision, en UTC. |
| `kind` | `approved` \| `needs_more` \| `rejected` \| `suspended` \| `reactivated` \| `appeal_accepted` \| `appeal_rejected` \| `report_resolved` | non | Nature de la décision : approved = dossier approuvé, needs_more = pièces complémentaires demandées, rejected = dossier refusé, suspended = compte suspendu, reactivated = compte réactivé, appeal_accepted = recours accepté, appeal_rejected = recours refusé, report_resolved = signalement traité. |
| `message` | string | non | Message de l'administrateur au praticien. |

### <a id="schema-decisionitemdto"></a>DecisionItemDto

Décision ou acte d'administration enregistré sur un compte (historique append-only, renvoyé du plus récent au plus ancien).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `adminId` | string (uuid) | non | Identifiant de l'administrateur auteur de la décision. |
| `checklist` | object | non | Liste de contrôle libre saisie avec la décision (clés et valeurs JSON). Pour les actes de gestion de compte, contient les statuts avant et après (previousStatus, newStatus) ou la décision contestée (decisionId) ; objet vide s'il n'y en a pas. |
| `decidedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la décision. |
| `id` | string (uuid) | non | Identifiant de la décision. |
| `internalNote` | string | non | Note interne de l'administration, jamais transmise au praticien ; null si absente. |
| `kind` | `approved` \| `needs_more` \| `rejected` \| `suspended` \| `reactivated` \| `appeal_accepted` \| `appeal_rejected` \| `report_resolved` | non | Nature de l'acte : approved, needs_more, rejected (vérification du dossier), suspended, reactivated (gestion du compte), appeal_accepted, appeal_rejected (recours), report_resolved (réservé, jamais produit en V1). |
| `messageToPractitioner` | string | non | Message transmis au praticien (complément demandé, motif du refus ou de la suspension, réponse au recours) ; null s'il n'y en a pas (par exemple une approbation sans message). |

### <a id="schema-decisionrequest"></a>DecisionRequest

Décision de l'administrateur sur un dossier en cours d'examen.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `checklist` | object | non | Liste de contrôle libre (clés et valeurs JSON), 20 000 caractères au plus une fois sérialisée (422 TOO_LARGE) ; absent = objet vide. |
| `force` | boolean | non | Pour approved uniquement : vrai pour approuver même si tous les justificatifs ne sont pas conformes ; une note interne est alors obligatoire. Absent = faux. |
| `internalNote` | string | non | Note interne, jamais transmise au praticien, 4000 caractères au plus ; obligatoire pour approved avec force=true (422 NOTE_REQUIRED). |
| `kind` | `approved` \| `needs_more` \| `rejected` | oui | Issue : approved (dossier validé), needs_more (complément demandé) ou rejected (dossier refusé). |
| `messageToPractitioner` | string | non | Message envoyé au praticien par e-mail ; obligatoire pour needs_more et rejected (422 MESSAGE_REQUIRED), 4000 caractères au plus ; facultatif pour approved. |

### <a id="schema-directoryvocabularydto"></a>DirectoryVocabularyDto

Listes fermées de l'annuaire. Seules les entrées actives sont rendues, dans l'ordre d'affichage.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `audiences` | [Item](#schema-item)[] | non | Publics accueillis actifs, par rang puis libellé français (liste administrable) : par exemple adults, young_adults, adolescents, children, couples_families. |
| `languages` | [Item](#schema-item)[] | non | Langues proposées par défaut (15 codes ISO 639-1, triées par libellé français) ; tout autre code ISO 639-1 reste accepté dans le profil. |
| `modalities` | [Item](#schema-item)[] | non | Modalités de consultation, liste fixe : in_person (au cabinet), video (en visio), home (à domicile). |
| `specialties` | [Item](#schema-item)[] | non | Spécialités actives, par rang puis libellé français (liste administrable). |

### <a id="schema-dismissedsessiondto"></a>DismissedSessionDto

Séance écartée : mêmes champs qu'une séance à facturer, plus son patient. Aucun texte clinique.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer (int32) | non | Tarif retenu en centimes d'euro. Null quand rateSource vaut none. |
| `durationMin` | integer (int32) | non | Durée retenue à la clôture, en minutes. Null si inconnue. |
| `modality` | string | non | Modalité : in_person, video, phone ou email. |
| `occurredOn` | string (date) | non | Jour de la séance (AAAA-MM-JJ), au fuseau Europe/Paris. |
| `patient` | [BillingPatientRefDto](#schema-billingpatientrefdto) | non | Patient de la séance. |
| `rateSource` | `session` \| `patient` \| `service` \| `none` | non | Origine du tarif (G Q87) : session, patient, service ou none. |
| `serviceId` | string (uuid) | non | Prestation retenue : celle choisie pour la séance, sinon la prestation par défaut. Null sans prestation. |
| `serviceLabel` | string | non | Libellé de la prestation retenue. Null sans prestation. |
| `sessionEntryId` | string (uuid) | non | Identifiant de la séance (entrée de type session). |

### <a id="schema-dismissedsessionsdto"></a>DismissedSessionsDto

Séances écartées (« ne pas facturer ») des 90 derniers jours, la plus récente d'abord.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `sessions` | [DismissedSessionDto](#schema-dismissedsessiondto)[] | non | Séances écartées, chacune avec son patient. |

### <a id="schema-documentdto"></a>DocumentDto

Justificatif déposé dans le dossier professionnel. Aucune clé de stockage ni empreinte n'est exposée ; le fichier se lit via GET /api/me/verification/documents/{id}/url.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | string (uuid) | non | Identifiant du justificatif. |
| `issuer` | string | non | Établissement ou organisme émetteur ; null si non renseigné. |
| `mime` | `application/pdf` \| `image/jpeg` \| `image/png` | non | Type MIME détecté par signature du fichier (jamais d'après l'extension). L'image est ré-encodée sans métadonnées, le PDF est conservé tel quel. |
| `purged` | boolean | non | true si le fichier a été purgé du stockage (90 jours après la décision) : les métadonnées restent, mais l'URL et le fichier répondent 410 DOCUMENT_PURGED. |
| `reviewedStatus` | `pending` \| `conform` \| `non_conform` | non | Résultat de l'examen du justificatif par l'administration : pending = pas encore examiné, conform = conforme, non_conform = non conforme. |
| `sizeBytes` | integer (int32) | non | Taille du fichier stocké, en octets (10 Mo au maximum). |
| `title` | string | non | Intitulé saisi par le praticien (200 caractères au maximum). |
| `type` | `diploma` \| `registration` \| `certification` \| `professional_card` \| `identity` \| `other` | non | Nature du justificatif : diploma = diplôme, registration = attestation d'inscription (ADELI ou RPPS), certification = certification (coach), professional_card = carte professionnelle, identity = pièce d'identité, other = autre pièce. Un diplôme et une pièce d'identité sont obligatoires pour soumettre le dossier. |
| `uploadedAt` | string (date-time) | non | Date-heure du dépôt, en UTC. |
| `year` | integer (int32) | non | Année d'obtention, de 1950 à 2100 ; null si non renseignée. |

### <a id="schema-dossierdto"></a>DossierDto

Dossier complet d'un praticien pour la vérification : identité, coordonnées, justificatifs et historique des décisions. Aucune donnée patient.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `contact` | [ContactDto](#schema-contactdto) | non | Coordonnées professionnelles. |
| `createdAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de création du compte. |
| `decisions` | [DecisionItemDto](#schema-decisionitemdto)[] | non | Historique des décisions sur ce compte, du plus récent au plus ancien. |
| `displayName` | string | non | Nom d'affichage. |
| `documents` | [AdminDocumentDto](#schema-admindocumentdto)[] | non | Justificatifs de vérification non retirés par le praticien, du plus ancien au plus récent. |
| `email` | string | non | Adresse e-mail de connexion. |
| `emailConfirmedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de confirmation de l'e-mail ; null si non confirmé. |
| `firstName` | string | non | Prénom. |
| `lastName` | string | non | Nom de famille. |
| `locale` | string | non | Langue de l'interface du praticien (code ISO 639-1). |
| `overdue` | boolean | non | Vrai si le dossier est under_review depuis plus de 2 jours ouvrés après submittedAt. |
| `practitionerId` | string (uuid) | non | Identifiant du praticien. |
| `profession` | `psychologist` \| `psychiatrist` \| `coach` | non | Profession déclarée. |
| `submittedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la dernière soumission du dossier ; null si aucune soumission n'est journalisée. |
| `verificationStatus` | `email_pending` \| `docs_pending` \| `under_review` \| `approved` \| `needs_more` \| `rejected` \| `suspended` \| `closed` | non | État de vérification du compte : email_pending, docs_pending, under_review, approved, needs_more, rejected, suspended ou closed. |
| `verifiedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la dernière approbation ; null si le dossier n'a jamais été approuvé. |

### <a id="schema-draftsdto"></a>DraftsDto

Brouillons et séance ouverte.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `count` | integer (int32) | non | Nombre d'entrées en brouillon non archivées. |
| `openSession` | [OpenSessionDto](#schema-opensessiondto) | non | Séance non clôturée la plus récente ; null s'il n'y en a pas. |

### <a id="schema-emailchangerequest"></a>EmailChangeRequest

Changement d'adresse e-mail. Sans session (compte non confirmé) : email, password et newEmail. Avec une session (compte confirmé) : password et newEmail seulement, le compte est celui de la session et email est ignoré. Le mot de passe prouve l'identité de l'appelant.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `email` | string | non | Adresse e-mail actuelle du compte (254 caractères au maximum). Obligatoire sans session ; ignorée avec une session. |
| `newEmail` | string (email) | oui | Nouvelle adresse e-mail qui recevra le lien de confirmation (254 caractères au maximum). L'adresse actuelle ne change qu'à la confirmation. |
| `password` | string | oui | Mot de passe actuel du compte (200 caractères au maximum). |

### <a id="schema-emailconfirmrequest"></a>EmailConfirmRequest

Jeton de confirmation d'adresse e-mail reçu par e-mail.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `token` | string | oui | Jeton à usage unique reçu dans l'e-mail de confirmation, valable 24 h (200 caractères au maximum). |

### <a id="schema-emailresendrequest"></a>EmailResendRequest

Demande de renvoi de l'e-mail de confirmation.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `email` | string (email) | oui | Adresse e-mail du compte non confirmé (254 caractères au maximum). |

### <a id="schema-emotionview"></a>EmotionView

Émotion utilisable dans un ressenti : globale (catalogue du produit, 29 émotions) ou personnalisée par le praticien connecté.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `active` | boolean | non | true si l'émotion peut être choisie. Les listes ne renvoient que des émotions actives ; une personnalisée fusionnée devient inactive jusqu'à l'annulation de la fusion. |
| `code` | string | non | Code stable de l'émotion : mot anglais en minuscules pour une globale (anxiety, joy…), « c_ » suivi de 8 caractères hexadécimaux pour une personnalisée. |
| `family` | `joy` \| `trust` \| `fear` \| `surprise` \| `sadness` \| `disgust` \| `anger` \| `anticipation` | non | Famille de la roue de Plutchik à laquelle l'émotion est rattachée. |
| `intensityLevel` | integer (int32) | non | Niveau d'intensité lexicale Plutchik : 1 faible, 2 moyen, 3 fort. Null pour les ajouts cliniques (anxiety, guilt, shame, emptiness, calm) et pour les émotions personnalisées. |
| `labelAr` | string | non | Libellé arabe ; null pour une émotion personnalisée (un seul libellé, celui saisi par le praticien) ou pour une globale sans libellé arabe : afficher alors labelFr. |
| `labelEn` | string | non | Libellé anglais ; null pour une émotion personnalisée (saisie en français seulement). |
| `labelFr` | string | non | Libellé français affiché. |
| `scope` | `global` \| `custom` | non | Portée : global = catalogue du produit, custom = créée par le praticien. |

### <a id="schema-emotionsdto"></a>EmotionsDto

Émotions dominantes de la fenêtre.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `top` | [TopEmotionDto](#schema-topemotiondto)[] | non | 5 émotions au plus, par nombre de ressentis décroissant puis par code ; liste vide sans ressenti dans la fenêtre. |

### <a id="schema-entrydto"></a>EntryDto

Entrée clinique complète (version courante, détail selon le type, tags). Une entrée archivée reste lisible : archivedAt est alors renseigné. Les liens se lisent par GET /api/entries/{id}/links ; seule la réponse de création les porte dans links.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `archivedAt` | string (date-time) | non | Instant d'archivage UTC. Null si l'entrée n'est pas archivée. |
| `authorType` | `practitioner` | non | Provenance de l'entrée. Lecture seule : vaut toujours practitioner en V1, jamais acceptée en écriture (422 UNKNOWN_FIELD). |
| `body` | string | non | Texte de la version courante. Null si la version n'en a pas. |
| `feeling` | [EntryFeelingDto](#schema-entryfeelingdto) | non | Détail du ressenti. Renseigné pour le type feeling, null sinon. |
| `id` | string (uuid) | non | Identifiant de l'entrée. |
| `linkCount` | integer (int32) | non | Nombre de liens acceptés portant sur l'entrée. |
| `links` | [EntryLinkDto](#schema-entrylinkdto)[] | non | Liens posés à la création, dans leur sens réel. Renseigné uniquement dans la réponse 201 de POST /api/patients/{id}/entries (liste vide si aucun lien demandé) ; null partout ailleurs (utiliser GET /api/entries/{id}/links). |
| `medication` | [EntryMedicationDto](#schema-entrymedicationdto) | non | Détail du médicament. Renseigné pour le type medication, null sinon. |
| `occurred` | [EntryOccurredDto](#schema-entryoccurreddto) | non | Moment auquel l'entrée a eu lieu, avec sa précision. |
| `patientId` | string (uuid) | non | Identifiant du patient du dossier. |
| `recordedAt` | string (date-time) | non | Instant d'enregistrement de l'entrée, UTC ISO 8601. |
| `session` | [EntrySessionDto](#schema-entrysessiondto) | non | Détail de la séance. Renseigné pour le type session, null sinon. |
| `sessionId` | string (uuid) | non | Identifiant de la séance à laquelle l'entrée appartient. Null pour une séance (une séance n'est rattachée à aucune séance). |
| `status` | `draft` \| `final` | non | Statut : draft = brouillon ; final = définitive. L'archivage n'est pas un statut, il est porté par archivedAt. |
| `tags` | string[] | non | Libellés des tags actifs de l'entrée, triés sans tenir compte de la casse. Liste vide s'il n'y en a pas. |
| `title` | string | non | Titre de la version courante. Null si la version n'en a pas. |
| `type` | `note` \| `event` \| `situation` \| `feeling` \| `session` \| `medication` | non | Type de l'entrée. |
| `version` | integer (int32) | non | Numéro de la version courante, à partir de 1. Incrémenté à chaque correction hors fenêtre de grâce de 1 h 15. |
| `visibility` | `private` \| `clinical` | non | Visibilité : private = visible du seul praticien auteur, exclue de l'export ; clinical = partagée avec l'équipe clinique. |

### <a id="schema-entryfeelingdto"></a>EntryFeelingDto

Détail d'un ressenti (type feeling).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `arousal` | integer (int32) | non | Activation (arousal) copiée de l'émotion au moment de la saisie. Null si l'émotion n'en a pas. Jamais fournie par l'appelant. |
| `emotionCode` | string | non | Code de l'émotion, issu du catalogue de vocabulaire du praticien. |
| `family` | string | non | Famille de l'émotion d'après le catalogue : joy, trust, fear, surprise, sadness, disgust, anger ou anticipation. Null si elle est inconnue. |
| `intensity` | integer (int32) | non | Intensité du ressenti, de 0 à 10. |
| `valence` | integer (int32) | non | Valence copiée de l'émotion au moment de la saisie. Null si l'émotion n'en a pas. Jamais fournie par l'appelant. |

### <a id="schema-entryfeelingrequest"></a>EntryFeelingRequest

Détail d'un ressenti. À la création, les deux champs sont obligatoires pour le type feeling. En PATCH, un champ absent est conservé.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `emotionCode` | string | non | Code d'une émotion active du catalogue du praticien. Inconnu : UNKNOWN_EMOTION sur feeling.emotionCode. |
| `intensity` | integer (int32) | non | Intensité du ressenti, de 0 à 10 (OUT_OF_RANGE sinon). |

### <a id="schema-entrylinkdto"></a>EntryLinkDto

Lien accepté posé avec une nouvelle entrée, dans son sens réel (source vers cible).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | string (uuid) | non | Identifiant du lien. |
| `label` | string | non | Verbe du lien vu depuis la nouvelle entrée : libellé inverse si elle est la cible d'un type dirigé. En anglais si Accept-Language vaut en, en français sinon. |
| `linkType` | string | non | Code du type de lien. |
| `sourceId` | string (uuid) | non | Entrée source du lien. |
| `targetId` | string (uuid) | non | Entrée cible du lien. |

### <a id="schema-entrylinkrequest"></a>EntryLinkRequest

Lien à poser avec une nouvelle entrée, accepté en même temps qu'elle (tout ou rien).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `direction` | `outgoing` \| `incoming` | non | Sens vu depuis la nouvelle entrée : outgoing (défaut) = elle est la source ; incoming = elle est la cible. Autre valeur : INVALID_VALUE. |
| `linkType` | string | non | Code du type de lien. Obligatoire (REQUIRED). Inconnu ou retiré de la saisie (caused_by, follows, part_of) : UNKNOWN_LINK_TYPE ; non permis pour ce couple d'entrées : LINK_TYPE_NOT_ALLOWED (la réponse porte alors allowedLinkTypes). |
| `targetId` | string (uuid) | non | Entrée à lier. Obligatoire (REQUIRED). |

### <a id="schema-entrymedicationdto"></a>EntryMedicationDto

Détail d'un médicament (type medication).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `dosage` | string | non | Posologie, texte libre. |
| `frequency` | string | non | Fréquence de prise, texte libre. |
| `molecule` | string | non | Molécule ou nom du médicament. |
| `periodFrom` | string (date) | non | Début de la période de prise, date ISO 8601 (AAAA-MM-JJ). |
| `periodTo` | string (date) | non | Fin de la période de prise, date ISO 8601 (AAAA-MM-JJ). Null si en cours. |
| `prescriber` | string | non | Prescripteur, texte libre. |

### <a id="schema-entrymedicationrequest"></a>EntryMedicationRequest

Détail d'un médicament. À la création, molecule est obligatoire pour le type medication. En PATCH, un champ absent est conservé.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `dosage` | string | non | Posologie, texte libre. |
| `frequency` | string | non | Fréquence de prise, texte libre. |
| `molecule` | string | non | Molécule ou nom du médicament. |
| `periodFrom` | string (date) | non | Début de la période de prise, date ISO 8601 (AAAA-MM-JJ). |
| `periodTo` | string (date) | non | Fin de la période de prise, date ISO 8601 (AAAA-MM-JJ). |
| `prescriber` | string | non | Prescripteur, texte libre. |

### <a id="schema-entryoccurreddto"></a>EntryOccurredDto

Moment auquel l'entrée a eu lieu, avec sa précision. Les bornes sont en UTC. Pour une précision autre qu'exact, les bornes sont celles de la période désignée (jour, mois, année entiers).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `from` | string (date-time) | non | Début de l'occurrence, date-heure UTC ISO 8601. |
| `label` | string | non | Libellé de la période ou de la phase de vie (precision period ou life_phase). Null sinon. |
| `precision` | `exact` \| `day` \| `month` \| `year` \| `period` \| `life_phase` | non | Précision de la date : exact = date-heure connue ; day = jour connu ; month = mois connu ; year = année connue ; period = période libre avec libellé ; life_phase = phase de vie (bornes déduites de la date de naissance du patient). |
| `to` | string (date-time) | non | Fin de l'occurrence, date-heure UTC ISO 8601. Null pour une situation en cours (sans fin). |

### <a id="schema-entryoccurredrequest"></a>EntryOccurredRequest

Moment auquel l'entrée a eu lieu. Remplacé en entier lors d'un PATCH. Absent à la création : l'instant de saisie est utilisé (sauf pour une situation, où il est obligatoire).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `from` | string (date-time) | non | Début de l'occurrence, date-heure UTC ISO 8601. Obligatoire (REQUIRED) sauf pour la précision life_phase. |
| `label` | string | non | Libellé de la période (precision period) ou de la phase de vie (precision life_phase). |
| `precision` | `exact` \| `day` \| `month` \| `year` \| `period` \| `life_phase` | non | Précision de la date : exact (défaut) = date-heure connue ; day = jour connu ; month = mois connu ; year = année connue ; period = période libre (libellé obligatoire) ; life_phase = phase de vie reconnue par son libellé (enfance), bornes déduites de la date de naissance du patient. Toute autre valeur : INVALID_VALUE sur occurred.precision. |
| `to` | string (date-time) | non | Fin de l'occurrence, date-heure UTC ISO 8601, jamais avant from (INVALID_TIME sur occurred.to). Absente : pour une situation, elle est en cours ; pour les autres types, égale à from (la précision period exige une fin). |

### <a id="schema-entrysearchemotionfacetdto"></a>EntrySearchEmotionFacetDto

Facette par émotion (ressentis).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | non | Code de l'émotion. |
| `count` | integer (int32) | non | Nombre de résultats exacts portant cette émotion. |
| `label` | string | non | Libellé français de l'émotion. |

### <a id="schema-entrysearchfacetsdto"></a>EntrySearchFacetsDto

Compteurs sur les résultats exacts, triés par effectif décroissant ; chaque facette ignore son propre filtre pour que les puces gardent leur compteur.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `emotions` | [EntrySearchEmotionFacetDto](#schema-entrysearchemotionfacetdto)[] | non | Répartition par émotion. |
| `tags` | [EntrySearchTagFacetDto](#schema-entrysearchtagfacetdto)[] | non | Répartition par tag. |
| `types` | [EntrySearchTypeFacetDto](#schema-entrysearchtypefacetdto)[] | non | Répartition par type d'entrée. |

### <a id="schema-entrysearchitemdto"></a>EntrySearchItemDto

Une entrée trouvée. title et snippet sont des fragments HTML échappés ; seule la balise mark y est ajoutée, autour des mots trouvés.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `approximate` | boolean | non | true pour un résultat approché (tolérance aux fautes de frappe), false pour un résultat exact. |
| `archivedAt` | string (date-time) | non | Date-heure d'archivage, UTC ISO 8601 ; null si l'entrée n'est pas archivée (toujours null sans includeArchived). |
| `emotionCode` | string | non | Code de l'émotion pour un ressenti, null pour les autres types. |
| `entryId` | string (uuid) | non | Identifiant de l'entrée. |
| `occurredFrom` | string (date-time) | non | Début de l'événement concerné (occurred_from), UTC ISO 8601. |
| `occurredPrecision` | `exact` \| `day` \| `month` \| `year` \| `period` \| `life_phase` | non | Précision de la date : exact = date-heure connue, day = jour connu, month = mois connu, year = année connue, period = période, life_phase = phase de vie. |
| `occurredTo` | string (date-time) | non | Fin de l'événement concerné (occurred_to), UTC ISO 8601 ; null si ponctuel ou en cours. |
| `rank` | number (double) | non | Pertinence (ts_rank_cd, multipliée par 1,5 pour les entrées de moins de 90 jours) ; null pour un résultat approché ou une recherche sans texte. |
| `sessionId` | string (uuid) | non | Identifiant de la séance de rattachement ; null pour une entrée de type session (une séance n'est rattachée à aucune séance). |
| `similarity` | number (double) | non | Similarité trigramme de 0 à 1 (seuil 0,3) ; null pour un résultat exact. |
| `snippet` | string | non | Extrait du corps en HTML échappé, mots trouvés entourés de mark (sans texte de recherche : début du corps, 200 caractères au plus, « … » si tronqué) ; null si l'entrée n'a pas de corps. |
| `tags` | string[] | non | Libellés des tags de l'entrée, triés ; liste vide si aucun. |
| `title` | string | non | Titre de la version courante en HTML échappé, mots trouvés entourés de mark si la recherche a un texte ; null si l'entrée n'a pas de titre. |
| `type` | `note` \| `event` \| `situation` \| `feeling` \| `session` \| `medication` | non | Code du type d'entrée. |
| `version` | integer (int32) | non | Numéro de la version courante de l'entrée. |
| `visibility` | `private` \| `clinical` | non | Visibilité : private = réservée à son auteur, clinical = dossier clinique. |

### <a id="schema-entrysearchquerydto"></a>EntrySearchQueryDto

Requête telle que le serveur l'a interprétée à partir du paramètre q.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `after` | string (date-time) | non | Borne inclusive déduite de après: / after: (premier instant suivant la période, UTC ISO 8601) ; null sans jeton. |
| `before` | string (date-time) | non | Borne exclusive déduite de avant: / before: (début de la période, UTC ISO 8601) ; null sans jeton. |
| `emotions` | string[] | non | Valeurs des jetons émotion: / emotion: de q (hors paramètre emotions). |
| `tags` | string[] | non | Valeurs des jetons tag: de q (hors paramètre tags). |
| `text` | string | non | Texte libre restant après retrait des jetons (tag:, émotion:, avant:, après:) ; chaîne vide s'il n'en reste pas (recherche sans texte). |

### <a id="schema-entrysearchresultdto"></a>EntrySearchResultDto

Page de résultats d'une recherche : entrées, facettes et requête interprétée. Pagination par numéro de page (20 par page), non par curseur.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `approximateCount` | integer (int32) | non | Nombre de résultats approchés dans items (page 1 seulement, et seulement s'il y a moins de 3 résultats exacts, avec un texte sans exclusion -mot ; 0 sinon). |
| `exactCount` | integer (int32) | non | Nombre de résultats exacts dans items. |
| `facets` | [EntrySearchFacetsDto](#schema-entrysearchfacetsdto) | non | Facettes calculées sur les résultats exacts. |
| `items` | [EntrySearchItemDto](#schema-entrysearchitemdto)[] | non | Résultats de la page : exacts d'abord (par pertinence, puis date décroissante), puis approchés (par similarité). Sans texte : par date décroissante. |
| `page` | integer (int32) | non | Numéro de la page renvoyée, à partir de 1. |
| `pageSize` | integer (int32) | non | Taille de page, fixe : 20. |
| `query` | [EntrySearchQueryDto](#schema-entrysearchquerydto) | non | Requête telle que le serveur l'a interprétée. |
| `tookMs` | integer (int64) | non | Durée de traitement côté serveur, en millisecondes. |
| `total` | integer (int64) | non | Nombre total de résultats exacts sur toutes les pages, hors résultats approchés. |

### <a id="schema-entrysearchtagfacetdto"></a>EntrySearchTagFacetDto

Facette par tag.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `count` | integer (int32) | non | Nombre de résultats exacts portant ce tag. |
| `id` | string (uuid) | non | Identifiant du tag. |
| `label` | string | non | Libellé du tag. |

### <a id="schema-entrysearchtypefacetdto"></a>EntrySearchTypeFacetDto

Facette par type d'entrée.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | `note` \| `event` \| `situation` \| `feeling` \| `session` \| `medication` | non | Code du type d'entrée. |
| `count` | integer (int32) | non | Nombre de résultats exacts de ce type. |

### <a id="schema-entrysessiondto"></a>EntrySessionDto

Détail d'une séance (type session).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `closedAt` | string (date-time) | non | Instant de clôture UTC. Null tant que la séance est ouverte. |
| `durationMin` | integer (int32) | non | Durée en minutes (1 à 600). Null tant que la séance n'est pas clôturée, ou si le contact n'en a pas. |
| `kind` | `intake` \| `session` \| `contact` | non | Genre de séance : intake = séance d'accueil créée avec le patient ; session = séance ordinaire ; contact = contact hors rendez-vous (téléphone, e-mail) consigné après coup. |
| `modality` | `in_person` \| `video` \| `phone` \| `email` | non | Modalité de la séance. |

### <a id="schema-entrysessionrequest"></a>EntrySessionRequest

Détail d'une séance. À la création d'une entrée de type session, seule la modalité est acceptée (la durée se donne à la clôture : NOT_ALLOWED_ON_CREATE sur session.durationMin). En PATCH, un champ absent est conservé ; le genre et la clôture ne se modifient pas.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `durationMin` | integer (int32) | non | Durée en minutes, de 1 à 600 (OUT_OF_RANGE sinon). |
| `modality` | `in_person` \| `video` \| `phone` \| `email` | non | Modalité de la séance (obligatoire pour le type session). |

### <a id="schema-entrytypeview"></a>EntryTypeView

Type d'entrée clinique du catalogue (six types en V1 : note, event, situation, feeling, session, medication).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | `note` \| `event` \| `situation` \| `feeling` \| `session` \| `medication` | non | Code stable du type d'entrée. |
| `detailTable` | string | non | Nom de la table de détail propre au type (entry_feeling, entry_session, entry_medication) ; null pour les types sans détail (note, event, situation). |
| `hasDuration` | boolean | non | true si le type porte une durée (situation, session, medication), false sinon. |
| `labelAr` | string | non | Libellé arabe ; null s'il n'y en a pas : afficher alors labelFr. |
| `labelEn` | string | non | Libellé anglais. |
| `labelFr` | string | non | Libellé français affiché. |
| `sortOrder` | integer (int32) | non | Rang d'affichage, croissant ; la liste est déjà triée dans cet ordre. |

### <a id="schema-entryversiondto"></a>EntryVersionDto

Une version d'une entrée. La liste est ordonnée de la plus récente à la plus ancienne.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `authorId` | string (uuid) | non | Identifiant du praticien auteur de cette version. |
| `authorType` | `practitioner` | non | Provenance de l'entrée. Lecture seule : vaut toujours practitioner en V1. |
| `body` | string | non | Texte de cette version. Null s'il n'y en a pas. |
| `createdAt` | string (date-time) | non | Instant de création de la version, UTC ISO 8601. |
| `reason` | string | non | Motif de la correction (champ reason du PATCH). Null pour la version 1 ou si aucun motif n'a été donné. |
| `title` | string | non | Titre de cette version. Null s'il n'y en a pas. |
| `version` | integer (int32) | non | Numéro de la version, à partir de 1. |

### <a id="schema-expandgraphrequest"></a>ExpandGraphRequest

Groupe à développer : exactement un de superNodeId et memberIds (422 INVALID_VALUE sinon).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `memberIds` | string (uuid)[] | non | Identifiants des entrées à rendre : 1 à 500, sans doublon, toutes non archivées et du patient de l'URL. Exclusif avec superNodeId. |
| `superNodeId` | string | non | Identifiant d'un super-nœud reçu dans superNodes, de la forme sn:{neighborId}:{type d'entrée}. Exclusif avec memberIds. |

### <a id="schema-exportrequesteddto"></a>ExportRequestedDto

Réponse 202 : export asynchrone mis en file.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `jobId` | string (uuid) | non | Identifiant du job d'export. |
| `statusUrl` | string | non | URL relative de suivi (GET). Pour un compte refusé ou suspendu, identifié par ses identifiants, elle porte un jeton token valable sans session ; pour un compte connecté elle n'en porte pas, le suivi passe par la session. À interroger jusqu'à ce que status vaille done ou failed. |

### <a id="schema-exportstatusdto"></a>ExportStatusDto

Statut d'un export de compte.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `downloadUrl` | string | non | URL relative signée du fichier zip (GET /api/me/export/{jobId}/file avec exp et sig), valable une heure : relire le statut pour en obtenir une nouvelle. Renseignée seulement quand le job est terminé et le fichier encore conservé, null sinon. |
| `error` | string | non | Message d'erreur, renseigné seulement quand status vaut failed. |
| `expiresAt` | string (date-time) | non | Échéance du fichier, 7 jours après la fin : au-delà il n'est plus téléchargeable. Null tant que le job n'est pas terminé. |
| `finishedAt` | string (date-time) | non | Instant de fin du job, UTC ISO 8601. Null tant qu'il n'est pas fini. |
| `jobId` | string (uuid) | non | Identifiant du job d'export. |
| `requestedAt` | string (date-time) | non | Instant de la demande, UTC ISO 8601. |
| `status` | `queued` \| `running` \| `done` \| `failed` | non | État du job : queued = en attente ; running = en cours de génération ; done = terminé, fichier téléchargeable jusqu'à expiresAt ; failed = échec (voir error). |

### <a id="schema-facetcount"></a>FacetCount

Nombre de résultats pour une valeur d'une facette.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | non | Valeur de la facette : code de profession, de modalité, de public ou de langue. |
| `count` | integer (int64) | non | Nombre de fiches du lot filtré qui ont cette valeur. |

### <a id="schema-facets"></a>Facets

Facettes calculées sur le lot filtré, chacune triée par nombre décroissant ; la facette specialties ignore le filtre specialties. Les compteurs de toutes les facettes sont exacts jusqu'à 500 fiches examinées ; au-delà, ils portent sur les 500 premières dans l'ordre du tri (G Q48).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `audiences` | [FacetCount](#schema-facetcount)[] | non | Répartition par public accueilli. |
| `languages` | [FacetCount](#schema-facetcount)[] | non | Répartition par langue (ISO 639-1). |
| `modalities` | [FacetCount](#schema-facetcount)[] | non | Répartition par modalité (in_person, video, home). |
| `professions` | [FacetCount](#schema-facetcount)[] | non | Répartition par profession (psychologist, psychiatrist, coach). |
| `specialties` | [SpecialtyFacetCount](#schema-specialtyfacetcount)[] | non | Répartition par spécialité active de la liste fermée, avec libellés. Calculée sans le filtre specialties (les autres filtres s'appliquent) : le compteur d'un code est le nombre de résultats qu'il donnerait seul. |

### <a id="schema-feelingpointdto"></a>FeelingPointDto

Un ressenti : une valeur par point.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `at` | string (date-time) | non | Début du ressenti (occurred_from), UTC ISO 8601. |
| `date` | string (date) | non | Jour UTC de placement du point, AAAA-MM-JJ : le jour du ressenti, ou le milieu de la période pour un ressenti imprécis, plafonné à aujourd'hui. |
| `emotionCode` | string | non | Code de l'émotion ressentie. |
| `entryId` | string (uuid) | non | Identifiant de l'entrée ressenti. |
| `family` | string | non | Famille de l'émotion (joy, trust, fear, surprise, sadness, disgust, anger, anticipation) ; null si l'émotion n'est plus au catalogue. |
| `intensity` | integer (int32) | non | Intensité du ressenti, de 0 à 10. |
| `sessionId` | string (uuid) | non | Identifiant de la séance de rattachement. |
| `valence` | integer (int32) | non | Valence de l'émotion, de -2 (très négative) à 2 (très positive) ; null si inconnue. |

### <a id="schema-feelingseriesdto"></a>FeelingSeriesDto

Série de la courbe : une émotion de la fenêtre.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `count` | integer (int32) | non | Nombre de ressentis de cette émotion dans la fenêtre. |
| `emotionCode` | string | non | Code de l'émotion. |
| `family` | string | non | Famille de l'émotion ; null si elle n'est plus au catalogue. |
| `label` | string | non | Libellé français. |
| `labelEn` | string | non | Libellé anglais ; null s'il n'existe pas. |

### <a id="schema-feelingsdto"></a>FeelingsDto

Ressentis réels de la fenêtre, repères de médicament et jours de séance.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `markers` | [TrendMarkerDto](#schema-trendmarkerdto)[] | non | Repères de médicament (début, fin) de la fenêtre. |
| `points` | [FeelingPointDto](#schema-feelingpointdto)[] | non | Exactement un point par ressenti non archivé de la fenêtre, hors phases de vie (précision life_phase), du plus ancien au plus récent. |
| `series` | [FeelingSeriesDto](#schema-feelingseriesdto)[] | non | Une série par émotion présente dans la fenêtre, par nombre de ressentis décroissant puis par code. |
| `ticks` | string (date)[] | non | Jours UTC des séances de la fenêtre, croissants, sans doublon (AAAA-MM-JJ). |

### <a id="schema-fieldproblem"></a>FieldProblem

Une erreur de champ dans errors[] (422, 400 de paramètre, 409 ENTRY_ARCHIVED des liens).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | non | Code stable de l'erreur de champ, à tester par le client : INVALID_FIELD, REQUIRED, OUT_OF_RANGE, TOO_LONG, INVALID_VALUE, INVALID_DATE, INVALID_FORMAT, UNKNOWN_FIELD, UNKNOWN_EMOTION… (liste sur chaque opération). Absent dans les modules vocabulary (tags, émotions) et directory (profil, annuaire public, contact), dont les erreurs de champ ne portent que field et message. |
| `field` | string | oui | Chemin du champ fautif dans le corps envoyé (notation pointée pour les objets imbriqués, ex. feeling.emotionCode) ; chaîne vide si l'erreur ne vise aucun champ précis. |
| `message` | string | oui | Message lisible, dans la langue d'Accept-Language (français par défaut). |

### <a id="schema-flagdto"></a>FlagDto

Drapeau actif posé sur un patient (point d'attention clinique). Un drapeau levé n'est plus renvoyé.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `kind` | `watch` \| `risk` \| `shared_care` | non | Nature du drapeau : watch = à surveiller (une raison est alors obligatoire), risk = risque, shared_care = suivi partagé avec un autre professionnel. |
| `reason` | string | non | Raison saisie par le praticien ; toujours renseignée pour watch, null pour risk et shared_care quand aucune raison n'a été saisie. |
| `setAt` | string (date-time) | non | Date-heure de pose du drapeau, UTC ISO 8601. |

### <a id="schema-flagrequest"></a>FlagRequest

Drapeau à poser sur un patient (à la création ou via POST /flags).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `kind` | `watch` \| `risk` \| `shared_care` | oui | Nature du drapeau : watch = à surveiller, risk = risque, shared_care = suivi partagé. Toute autre valeur est refusée (422 INVALID_VALUE), l'absence aussi (422 REQUIRED). |
| `reason` | string | non | Raison libre ; obligatoire (non vide) pour watch, facultative pour risk et shared_care. |

### <a id="schema-freebusydto"></a>FreeBusyDto

Ce qui entoure un créneau avant de le créer ou d'y déplacer un rendez-vous : conflits, rendez-vous précédent et suivant du même jour. Les rendez-vous invités (G Q60) comptent comme les autres : leur patientDisplayName vaut « Prénom Nom », ou « Invité purgé » après la purge, et previous / next portent guest au lieu de patient.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `conflicts` | [ConflictDto](#schema-conflictdto)[] | non | Rendez-vous actifs (planned, tentative) qui chevauchent le créneau, triés par début. Vide si le créneau est libre. |
| `next` | [AppointmentDto](#schema-appointmentdto) | non | Premier rendez-vous actif commençant au plus tôt à la fin du créneau, le même jour calendaire (fuseau tz). Null s'il n'y en a pas. |
| `previous` | [AppointmentDto](#schema-appointmentdto) | non | Dernier rendez-vous actif terminé au plus tard au début du créneau, le même jour calendaire (fuseau tz). Null s'il n'y en a pas. |

### <a id="schema-graphdto"></a>GraphDto

Graphe d'un patient : au plus 150 nœuds (500 pour un développement par expand), leurs arêtes et les groupes de nœuds regroupés.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `edges` | [GraphEdgeDto](#schema-graphedgedto)[] | non | Liens acceptés dont les deux extrémités sont des nœuds rendus (pour un expand : les liens incidents à au moins un membre). |
| `nodes` | [GraphNodeDto](#schema-graphnodedto)[] | non | Nœuds rendus, des plus proches de la racine aux plus éloignés, puis par degré décroissant, date de début décroissante et identifiant. |
| `superNodes` | [GraphSuperNodeDto](#schema-graphsupernodedto)[] | non | Groupes de nœuds regroupés en remplacement de leurs membres ; vide si rien n'a été regroupé, et toujours vide pour un expand. |
| `truncated` | boolean | non | true si le graphe est incomplet : des nœuds ont été regroupés en super-nœuds ou retirés pour tenir en 150 nœuds (500 pour un expand). |

### <a id="schema-graphedgedto"></a>GraphEdgeDto

Arête du graphe : un lien accepté entre deux nœuds rendus.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `directed` | boolean | non | true si le type est dirigé (flèche de source vers cible) ; false pour un type symétrique comme co_occurs, dont le sens est sans signification. |
| `id` | string (uuid) | non | Identifiant du lien. |
| `linkType` | string | non | Code du type de lien : triggers, treats, worsens, relieves ou co_occurs (référentiel GET /api/vocabulary/link-types). Un lien ancien peut porter un type retiré de la saisie (caused_by, follows, part_of, G Q112) : son libellé et son trait se lisent par GET /api/vocabulary/link-types?retired=true. |
| `provenance` | string | non | Origine du lien : manual en V1 (ai_suggested et ai_confirmed sont réservés à l'IA, V2). |
| `source` | string (uuid) | non | Identifiant de l'entrée source du lien. |
| `status` | string | non | Statut du lien : toujours accepted dans un graphe (les autres statuts n'y figurent pas). |
| `target` | string (uuid) | non | Identifiant de l'entrée cible du lien. |

### <a id="schema-graphnodedto"></a>GraphNodeDto

Nœud du graphe : une entrée non archivée du patient.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `authorType` | `practitioner` | non | Auteur de l'entrée : toujours practitioner en V1. Lecture seule, jamais accepté en écriture. |
| `degree` | integer (int32) | non | Nombre de liens acceptés de l'entrée dans tout le dossier du patient, pas seulement dans le graphe rendu. |
| `distance` | integer (int32) | non | Distance à la racine en nombre de liens : 0 pour la racine, 1 pour tous les nœuds d'un graphe sans racine et pour les membres d'un expand. |
| `emotion` | string | non | Code de l'émotion (référentiel GET /api/vocabulary/emotions) ; null sauf pour un ressenti (feeling). |
| `id` | string (uuid) | non | Identifiant de l'entrée. |
| `intensity` | integer (int32) | non | Intensité de 0 à 10 ; null sauf pour un ressenti (feeling). |
| `occurred` | string (date-time) | non | Début de l'occurrence de l'entrée (occurred.from), ISO 8601 UTC ; null si l'entrée n'a pas de date. |
| `title` | string | non | Titre de l'entrée ; null si elle n'en a pas. |
| `type` | string | non | Code du type d'entrée : note, event, situation, feeling, session ou medication (référentiel GET /api/vocabulary/entry-types). |

### <a id="schema-graphsupernodedto"></a>GraphSuperNodeDto

Super-nœud : regroupement de nœuds de degré 1 d'un même type d'entrée reliés au même voisin, rendu à la place de ses membres quand le graphe dépasse 150 nœuds.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `count` | integer (int32) | non | Nombre de nœuds regroupés (au moins 2). |
| `dominantEmotion` | string | non | Code de l'émotion la plus fréquente parmi les membres (ordre alphabétique à égalité) ; null si aucun membre n'a d'émotion. |
| `id` | string | non | Identifiant du groupe, de la forme sn:{neighborId}:{type d'entrée} ; à renvoyer tel quel dans superNodeId de POST /api/patients/{id}/graph/expand. |
| `memberIds` | string (uuid)[] | non | Identifiants des entrées regroupées, triés par ordre croissant. |
| `neighborId` | string (uuid) | non | Identifiant de l'entrée voisine, rendue dans nodes, à laquelle le groupe est relié. |
| `type` | string | non | Code du type d'entrée commun à tous les membres. |

### <a id="schema-guestdto"></a>GuestDto

Invité du rendez-vous : personne sans fiche patient (G Q60). Après la purge (6 mois après la fin ou l'annulation du rendez-vous ; 30 jours après l'annulation d'un rendez-vous en ligne qui n'a pas eu lieu), firstName, lastName, phone et email sont null et purgedAt est renseigné.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `email` | string | non | E-mail. Null si inconnu ou purgé. |
| `firstName` | string | non | Prénom. Null si inconnu ou purgé. |
| `lastName` | string | non | Nom. Null seulement après la purge. |
| `phone` | string | non | Téléphone. Null si inconnu ou purgé. |
| `purgedAt` | string (date-time) | non | Instant de la purge UTC. Null tant que l'invité n'est pas purgé. |

### <a id="schema-guestrequest"></a>GuestRequest

Invité : personne qui n'a pas encore de fiche patient (G Q60). Nom obligatoire, prénom, téléphone et e-mail facultatifs. Ses données ne vivent que dans le rendez-vous, avec les mêmes règles d'accès qu'un patient, et sont purgées 6 mois après la fin (ou l'annulation) du rendez-vous.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `email` | string | non | E-mail, 320 caractères au plus (OUT_OF_RANGE sinon) : une seule @, au moins un point après elle, aucun espace (INVALID_FORMAT sinon) ; chaîne vide : aucun e-mail. |
| `firstName` | string | non | Prénom, 100 caractères au plus. |
| `lastName` | string | oui | Nom, 100 caractères au plus. Obligatoire. |
| `phone` | string | non | Téléphone, 30 caractères au plus : chiffres, espaces, +, point, tiret, parenthèses, au moins un chiffre (INVALID_FORMAT sinon) ; chaîne vide : aucun téléphone. |

### <a id="schema-invoicealreadypaidrequest"></a>InvoiceAlreadyPaidRequest

Paiement du total reçu avant l'émission. Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `mode` | `transfer` \| `cheque` \| `cash` \| `card` \| `other` | oui | Mode : transfer, cheque, cash, card ou other ; un mode accepté par les réglages, other toujours (MODE_NOT_ACCEPTED sinon). |
| `receivedOn` | string (date) | oui | Date de réception (AAAA-MM-JJ), aujourd'hui au plus tard. |
| `reference` | string | non | Référence (numéro de chèque…), 120 caractères au plus. Facultative. |

### <a id="schema-invoicebatchdto"></a>InvoiceBatchDto

Brouillons créés, un par patient, dans l'ordre où chaque patient apparaît la première fois dans la demande.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `invoices` | [InvoiceBatchItemDto](#schema-invoicebatchitemdto)[] | non | Brouillons créés. |

### <a id="schema-invoicebatchitemdto"></a>InvoiceBatchItemDto

Brouillon créé pour un patient. Total en centimes d'euro entiers.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | string (uuid) | non | Identifiant du brouillon. |
| `patient` | [BillingPatientRefDto](#schema-billingpatientrefdto) | non | Patient du brouillon. |
| `total` | integer (int64) | non | Total du brouillon en centimes. |

### <a id="schema-invoicecreditnoterefdto"></a>InvoiceCreditNoteRefDto

Avoir émis sur cette facture.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | string (uuid) | non | Identifiant de l'avoir. |
| `issueDate` | string (date) | non | Date d'émission (AAAA-MM-JJ). |
| `number` | string | non | Numéro de l'avoir. |
| `total` | integer (int64) | non | Total de l'avoir en centimes, négatif. |

### <a id="schema-invoicedto"></a>InvoiceDto

Facture ou avoir, avec ses lignes, son émetteur, son destinataire et son historique. Montants en centimes d'euro entiers (6000 = 60,00 €).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `balanceDue` | integer (int64) | non | Reste dû en centimes, jamais négatif ; 0 pour un avoir. |
| `cancels` | [InvoiceRefDto](#schema-invoicerefdto) | non | Pour un avoir : la facture annulée. Null sinon. |
| `cancelsNumber` | string | non | Pour un avoir : numéro de la facture annulée. Null sinon. |
| `creditNoteNumber` | string | non | Numéro du dernier avoir émis sur cette facture. Null sans avoir. |
| `creditNotes` | [InvoiceCreditNoteRefDto](#schema-invoicecreditnoterefdto)[] | non | Avoirs émis sur cette facture, par date d'émission puis numéro. |
| `credited` | integer (int64) | non | Total crédité par les avoirs émis sur cette facture, en centimes, positif ; 0 pour un avoir. |
| `dueOn` | string (date) | non | Échéance effective (AAAA-MM-JJ). |
| `dueTerm` | `on_receipt` \| `days_15` \| `days_30` \| `date` | non | Échéance : on_receipt, days_15, days_30 ou date (dueOn choisie). |
| `footerNote` | string | non | Mention de bas de page. Null sans mention. |
| `history` | [InvoiceHistoryDto](#schema-invoicehistorydto)[] | non | Historique, du plus ancien au plus récent. |
| `id` | string (uuid) | non | Identifiant de la facture. |
| `issueDate` | string (date) | non | Date d'émission (AAAA-MM-JJ) ; pour un brouillon, la date d'émission prévue. |
| `issuer` | [InvoiceIssuerDto](#schema-invoiceissuerdto) | non | Émetteur. |
| `kind` | `invoice` \| `credit_note` | non | Nature : invoice (facture) ou credit_note (avoir). |
| `lastPaymentMode` | string | non | Mode du dernier paiement non annulé. Null sans paiement. |
| `lines` | [InvoiceLineDto](#schema-invoicelinedto)[] | non | Lignes, par position. |
| `nextNumberPreview` | string | non | Brouillon : numéro que la facture recevrait si elle était émise maintenant, dans la suite de l'année de sa date d'émission prévue (simple aperçu, attribué à l'émission). Null pour un document émis. |
| `number` | string | non | Numéro attribué à l'émission. Null pour un brouillon. |
| `overdue` | boolean | non | En retard : facture émise, échéance passée (au jour de Europe/Paris), reste dû positif. |
| `overdueDays` | integer (int32) | non | Jours de retard. Null sans retard. |
| `paid` | integer (int64) | non | Total payé en centimes, paiements annulés exclus ; pour un avoir, total remboursé. |
| `patient` | [BillingPatientRefDto](#schema-billingpatientrefdto) | non | Patient de la facture. |
| `payments` | [BillingPaymentDto](#schema-billingpaymentdto)[] | non | Paiements (M15-10) ; vide tant qu'il n'y en a pas. |
| `reasonCode` | `session_cancelled` \| `wrong_amount` \| `wrong_recipient` \| `other` | non | Pour un avoir : motif, session_cancelled, wrong_amount, wrong_recipient ou other. Null pour une facture. |
| `reasonText` | string | non | Pour un avoir : texte du motif. Null sans texte et pour une facture. |
| `recipient` | [InvoiceRecipientDto](#schema-invoicerecipientdto) | non | Destinataire. |
| `refundDue` | integer (int64) | non | Pour un avoir : montant encore à rembourser en centimes, positif : ce que l'avoir dépassait du reste dû de la facture à son émission, remboursements non annulés déduits. 0 pour une facture. |
| `status` | `draft` \| `due` \| `partial` \| `paid` \| `void` \| `issued` | non | Statut calculé : draft, due, partial, paid, void ; issued pour un avoir. |
| `subject` | [InvoiceSubjectDto](#schema-invoicesubjectdto) | non | Ce que la facture couvre. |
| `subtotal` | integer (int64) | non | Sous-total (somme des lignes) en centimes ; négatif pour un avoir. |
| `total` | integer (int64) | non | Total en centimes ; négatif pour un avoir (il retire ce montant de la facture annulée). |
| `updatedAt` | string (date-time) | non | Dernière modification, ISO 8601 UTC. |
| `vat` | integer (int64) | non | TVA en centimes, 0 hors régime assujetti ; négative pour un avoir. |

### <a id="schema-invoicehistorydto"></a>InvoiceHistoryDto

Événement de l'historique de la facture.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `at` | string (date-time) | non | Instant de l'événement, ISO 8601 UTC. |
| `detail` | object | non | Détail de l'événement ; pour draft_created : sessionCount (lignes de séance à la création) et batch (créé par lot). |
| `kind` | string | non | Nature : draft_created, issued, sent, payment_recorded, payment_cancelled, credit_note_issued, voided. |

### <a id="schema-invoiceissuerdto"></a>InvoiceIssuerDto

Émetteur : pour un brouillon, les réglages de facturation du moment ; pour un document émis, l'instantané pris à l'émission.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `acceptedModes` | string[] | non | Modes de paiement acceptés, parmi transfer, cheque, cash, card, other. |
| `addressLines` | string | non | Adresse, lignes séparées par des sauts de ligne. |
| `bankDetailsShown` | boolean | non | Coordonnées bancaires imprimées : réglage activé et IBAN enregistré (l'IBAN n'est jamais renvoyé). |
| `chequePayee` | string | non | Ordre des chèques. |
| `displayEmail` | string | non | E-mail affiché. |
| `displayPhone` | string | non | Téléphone affiché. |
| `name` | string | non | Nom affiché du praticien. |
| `professionalNumber` | string | non | Numéro professionnel (ADELI, RPPS). Null s'il n'est pas renseigné. |
| `siret` | string | non | SIRET (14 chiffres). Null s'il n'est pas renseigné. |
| `title` | string | non | Titre imprimé de la profession. |
| `vatMention` | string | non | Mention légale du régime de TVA (G Q92) ; null en régime assujetti, qui imprime HT, TVA et TTC. |
| `vatNumber` | string | non | Numéro de TVA intracommunautaire, en régime assujetti. |
| `vatRateBp` | integer (int32) | non | Taux de TVA en points de base (2000 = 20 %), en régime assujetti. |

### <a id="schema-invoicelinedto"></a>InvoiceLineDto

Ligne de facture. Aucun texte clinique : une date et une désignation. Montants en centimes d'euro entiers.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer (int64) | non | Montant : quantité × prix unitaire, en centimes ; sur un avoir, l'opposé du montant de la ligne annulée (négatif pour une ligne de séance). |
| `credited` | boolean | non | Ligne d'une facture annulée par un avoir ; toujours faux sur un avoir. |
| `id` | string (uuid) | non | Identifiant de la ligne (change quand les lignes sont remplacées). |
| `label` | string | non | Désignation. |
| `occurredOn` | string (date) | non | Date de la ligne (AAAA-MM-JJ). Null sans date. |
| `position` | integer (int32) | non | Position, à partir de 1. |
| `quantity` | integer (int32) | non | Quantité, de 1 à 999. |
| `serviceId` | string (uuid) | non | Prestation de la ligne. Null sans prestation. |
| `sessionEntryId` | string (uuid) | non | Séance facturée par cette ligne. Null pour une ligne libre. |
| `unitPrice` | integer (int32) | non | Prix unitaire en centimes ; négatif pour une remise ; sur un avoir, l'opposé du prix de la ligne annulée. |

### <a id="schema-invoicelinerequest"></a>InvoiceLineRequest

Ligne de facture. Avec sessionEntryId : ligne de la séance (désignation et prix donnés, date de la séance) ; sans : ligne libre. Prix en centimes d'euro entiers, négatif pour une remise ; un nombre décimal ou une chaîne est refusé (INVALID_FORMAT). Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `label` | string | oui | Désignation, obligatoire, 200 caractères au plus. Aucun texte clinique. |
| `occurredOn` | string (date) | non | Date de la ligne (AAAA-MM-JJ), facultative ; pour une ligne de séance, toujours le jour de la séance (la valeur envoyée est ignorée). |
| `quantity` | integer (int32) | non | Quantité, de 1 à 999 ; 1 si absente. |
| `serviceId` | string (uuid) | non | Prestation du praticien, non archivée (une prestation archivée depuis reste admise si une ligne actuelle du brouillon la porte). Facultative. |
| `sessionEntryId` | string (uuid) | non | Séance facturée par la ligne : séance close du patient de la facture, à facturer, écartée ou déjà dans ce brouillon. Absent pour une ligne libre. |
| `unitPrice` | integer (int32) | oui | Prix unitaire en centimes d'euro, entier de -10000000 à 10000000 ; négatif pour une remise. |

### <a id="schema-invoicepagedto"></a>InvoicePageDto

Une page de factures : brouillons d'abord, puis date d'émission décroissante, puis identifiant.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `items` | [InvoiceSummaryDto](#schema-invoicesummarydto)[] | non | Factures de la page. |
| `nextCursor` | string | non | Curseur opaque de la page suivante (paramètre cursor). Null sur la dernière page. |

### <a id="schema-invoicerecipientdto"></a>InvoiceRecipientDto

Destinataire : posé à la création depuis le patient (ou le tiers payeur) et son profil de facturation, modifiable sur un brouillon.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `addressLines` | string | non | Adresse, lignes séparées par des sauts de ligne. Null sans adresse. |
| `name` | string | non | Nom du destinataire. |
| `patientName` | string | non | Nom du patient quand le destinataire est quelqu'un d'autre (tiers payeur) ; null sinon. |

### <a id="schema-invoicerecipientrequest"></a>InvoiceRecipientRequest

Destinataire du brouillon : remplace nom et adresse. Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `addressLines` | string | non | Adresse, 300 caractères au plus ; null ou vide l'efface. |
| `name` | string | oui | Nom, obligatoire, 200 caractères au plus. |

### <a id="schema-invoicerefdto"></a>InvoiceRefDto

Facture que cet avoir annule.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | string (uuid) | non | Identifiant de la facture. |
| `number` | string | non | Numéro de la facture. |

### <a id="schema-invoicesubjectdto"></a>InvoiceSubjectDto

Ce que la facture couvre : nombre de lignes de séance, première et dernière date des lignes, et, pour une facture sans séance, la désignation de sa première ligne.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `firstOn` | string (date) | non | Plus ancienne date des lignes (AAAA-MM-JJ). Null sans date. |
| `label` | string | non | Désignation de la première ligne quand la facture n'a aucune ligne de séance ; null sinon. |
| `lastOn` | string (date) | non | Plus récente date des lignes (AAAA-MM-JJ). Null sans date. |
| `sessionCount` | integer (int32) | non | Nombre de lignes de séance. |

### <a id="schema-invoicesummarydto"></a>InvoiceSummaryDto

Facture ou avoir dans la liste. Montants en centimes d'euro entiers (6000 = 60,00 €).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `balanceDue` | integer (int64) | non | Reste dû en centimes : total moins payé moins crédité, jamais négatif ; 0 pour un avoir. |
| `cancelsNumber` | string | non | Pour un avoir : numéro de la facture qu'il annule. Null sinon. |
| `creditNoteNumber` | string | non | Numéro du dernier avoir émis sur cette facture. Null sans avoir. |
| `dueOn` | string (date) | non | Échéance effective (AAAA-MM-JJ) : la date choisie, sinon la date d'émission plus le délai (0, 15 ou 30 jours). |
| `id` | string (uuid) | non | Identifiant de la facture. |
| `issueDate` | string (date) | non | Date d'émission (AAAA-MM-JJ) ; pour un brouillon, la date d'émission prévue. |
| `kind` | `invoice` \| `credit_note` | non | Nature : invoice (facture) ou credit_note (avoir). |
| `lastPaymentMode` | string | non | Mode du dernier paiement non annulé (M15-10). Null sans paiement. |
| `number` | string | non | Numéro attribué à l'émission. Null pour un brouillon. |
| `overdue` | boolean | non | En retard : facture émise dont l'échéance est passée (au jour de Europe/Paris) et dont le reste dû est positif. |
| `overdueDays` | integer (int32) | non | Jours de retard (aujourd'hui moins l'échéance). Null sans retard. |
| `patient` | [BillingPatientRefDto](#schema-billingpatientrefdto) | non | Patient de la facture. |
| `status` | `draft` \| `due` \| `partial` \| `paid` \| `void` \| `issued` | non | Statut calculé : draft (brouillon), due (à payer), partial (en partie payée ou créditée), paid (soldée), void (annulée par un avoir) ; issued pour un avoir. |
| `subject` | [InvoiceSubjectDto](#schema-invoicesubjectdto) | non | Ce que la facture couvre. |
| `total` | integer (int64) | non | Total en centimes (sous-total plus TVA). Pour un brouillon, TVA calculée avec les réglages du moment. Négatif pour un avoir. |

### <a id="schema-issueinvoicerequest"></a>IssueInvoiceRequest

Émission d'un brouillon : numéro attendu (celui affiché, nextNumberPreview) et, si la facture est déjà réglée, le paiement reçu. Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `alreadyPaid` | [InvoiceAlreadyPaidRequest](#schema-invoicealreadypaidrequest) | non | Facture déjà réglée : un paiement du total est enregistré dans la même transaction que l'émission. Absent ou null : aucun paiement. |
| `expectedNumber` | string | oui | Numéro que le praticien a vu (nextNumberPreview du brouillon). S'il n'est plus le suivant de la suite : 409 INVOICE_NUMBER_CHANGED, rien n'est émis. |

### <a id="schema-item"></a>Item

Entrée d'une liste fermée de l'annuaire, avec ses libellés fr, en et ar.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | non | Code stable à envoyer dans le profil ou dans les filtres de recherche (minuscules et underscores, ou code de langue ISO 639-1). |
| `labelAr` | string | non | Libellé en arabe ; peut être null pour une entrée ajoutée sans : afficher alors labelFr. |
| `labelEn` | string | non | Libellé en anglais ; peut être null pour une entrée ajoutée sans. |
| `labelFr` | string | non | Libellé en français. |

### <a id="schema-itemdto"></a>ItemDto

Entrée du vocabulaire de l'annuaire, active ou non.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `active` | boolean | non | true si l'entrée est proposée dans l'annuaire ; false si désactivée (invisible dans GET /api/vocabulary/directory et refusée dans les profils). |
| `code` | string | non | Code stable de l'entrée, unique pour le type. |
| `kind` | `specialty` \| `audience` | non | Type de l'entrée : specialty (spécialité) ou audience (public). |
| `labelAr` | string | non | Libellé arabe ; null s'il n'y en a pas. |
| `labelEn` | string | non | Libellé anglais ; null s'il n'y en a pas. |
| `labelFr` | string | non | Libellé français. |
| `sortOrder` | integer (int32) | non | Rang d'affichage dans le type, de 0 à 32767. |
| `usedByPublishedProfiles` | integer (int32) | non | Nombre de fiches publiées qui utilisent ce code ; tant qu'il est supérieur à 0, l'entrée ne peut pas être désactivée. |

### <a id="schema-journaldto"></a>JournalDto

Page du journal d'administration, des plus récents aux plus anciens.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `items` | [JournalItemDto](#schema-journalitemdto)[] | non | Lignes du journal de la page. |
| `nextCursor` | string | non | Curseur opaque à renvoyer dans le paramètre cursor pour la page suivante ; null sur la dernière page. |
| `total` | integer (int64) | non | Nombre de lignes du journal qui respectent les filtres, toutes pages confondues : avec limit, il donne le nombre de pages. |

### <a id="schema-journalitemdto"></a>JournalItemDto

Ligne du journal d'administration : une décision ou un événement de sécurité. Jamais d'adresse IP ni de donnée patient.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `actor` | [ActorDto](#schema-actordto) | non | Administrateur auteur de l'acte ; null si l'événement n'est pas l'acte d'un administrateur (praticien lui-même ou système). |
| `actorType` | `admin` \| `practitioner` \| `system` | non | Nature de l'auteur : admin (un administrateur a agi), practitioner (le compte concerné lui-même) ou system (ni l'un ni l'autre). |
| `at` | string (date-time) | non | Date-heure UTC (ISO 8601) de l'événement. |
| `details` | object | non | Détails structurés de l'événement (clés et valeurs JSON variables selon kind, par exemple reason, previousStatus, newStatus, decisionId, appealId) ; objet vide s'il n'y en a pas. |
| `id` | string (uuid) | non | Identifiant de la ligne. |
| `kind` | string | non | Type d'événement, en minuscules avec points ou soulignés. Les décisions apparaissent sous admin.<kind> (admin.approved, admin.suspended, admin.appeal_accepted…), les événements de sécurité sous leur propre nom (admin.decision, admin.suspend, admin.reactivate, admin.appeal, admin.document_read, appeal.submitted, verification_submitted, session_revoked, login_failed, locked…). |
| `practitionerDisplayName` | string | non | Nom d'affichage du compte concerné ; null si practitionerId est null. |
| `practitionerId` | string (uuid) | non | Identifiant du compte concerné ; null si l'événement n'est rattaché à aucun compte. |
| `source` | `security_event` \| `verification_decision` | non | Table d'origine de la ligne : security_event (événement de sécurité) ou verification_decision (décision d'administration). |
| `summary` | string | non | Résumé lisible : le champ summary des détails s'il existe, sinon le message de la décision, sinon le type d'événement. |

### <a id="schema-lastloginresponse"></a>LastLoginResponse

Connexion précédente du praticien (antérieure à la session courante).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `at` | string (date-time) | non | Date de la connexion (UTC). |
| `city` | string | non | Ville déduite de l'adresse IP. Non renseignée en V1 : aucune géolocalisation, toujours null. |
| `device` | string | non | Appareil déduit de l'User-Agent, par exemple « Firefox · Linux ». null pour une connexion antérieure à cette fonction ou dont l'en-tête n'est pas reconnu. |

### <a id="schema-linkdto"></a>LinkDto

Lien entre deux entrées d'un même patient, vu depuis une entrée de référence (l'entrée de l'URL ; la source du lien pour un changement de type).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `authorId` | string (uuid) | non | Identifiant du praticien qui a posé le lien ; null pour une suggestion de l'IA (V2, jamais en V1). |
| `createdAt` | string (date-time) | non | Date de création du lien, ISO 8601 UTC. |
| `id` | string (uuid) | non | Identifiant du lien. |
| `label` | string | non | Verbe du lien vu depuis l'entrée de référence, dans la langue de la requête : le libellé direct si elle est la source, le libellé inverse si elle est la cible d'un type dirigé (par exemple « déclenche » ou « déclenché par »). Renseigné aussi pour un type retiré (par exemple « est causé par »). |
| `linkType` | string | non | Code du type de lien : triggers, treats, worsens, relieves ou co_occurs. Toujours le code du sens source vers cible, jamais un type passif. Un lien ancien peut porter un type retiré de la saisie (caused_by, follows, part_of, G Q112), rendu par GET /api/vocabulary/link-types seulement avec retired=true : label et sentence restent renseignés. |
| `provenance` | string | non | Origine du lien : manual (posé par le praticien), seule valeur produite en V1. Valeurs réservées à l'IA (V2) : ai_suggested, ai_confirmed. |
| `rationale` | string | non | Justification saisie à la pose du lien ; null si aucune. |
| `sentence` | string | non | Phrase lisible « entrée verbe autre entrée » vue depuis l'entrée de référence, dans la langue de la requête ; chaque entrée y est désignée par son titre, sinon par un extrait de 60 caractères de son texte, sinon par « une entrée ». |
| `sourceId` | string (uuid) | non | Identifiant de l'entrée source du lien. |
| `status` | string | non | Statut du lien : accepted (lien actif), seule valeur rendue en V1. Valeurs réservées : proposed et rejected (suggestions de l'IA, V2), superseded (lien remplacé ou supprimé, jamais rendu par cette API). |
| `targetId` | string (uuid) | non | Identifiant de l'entrée cible du lien. |

### <a id="schema-linktypeview"></a>LinkTypeView

Type de lien entre deux entrées, avec la matrice des types d'entrée admis en source et en cible. Cinq types sont proposés à la saisie (G Q112) : triggers, treats, worsens, relieves, co_occurs. Trois types retirés (caused_by, follows, part_of) ne sont plus proposés ni acceptés à l'écriture, mais un lien ancien peut encore en porter un : ils se lisent par GET /api/vocabulary/link-types?retired=true.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `allowedSourceTypes` | string[] | non | Codes des types d'entrée (voir /api/vocabulary/entry-types) admis comme source du lien. |
| `allowedTargetTypes` | string[] | non | Codes des types d'entrée admis comme cible du lien. |
| `code` | `triggers` \| `treats` \| `worsens` \| `relieves` \| `co_occurs` \| `caused_by` \| `follows` \| `part_of` | non | Code stable du type de lien. Proposés à la saisie : triggers, treats, worsens, relieves, co_occurs. Retirés (rendus seulement avec retired=true) : caused_by, follows, part_of. |
| `directed` | boolean | non | true si le lien a un sens (source vers cible) ; false si symétrique (co_occurs, le lien neutre « lié à »). |
| `inverseLabelAr` | string | non | Libellé arabe vu depuis l'entrée cible ; null si non orienté ou s'il n'y en a pas : afficher alors inverseLabelFr. |
| `inverseLabelEn` | string | non | Libellé anglais vu depuis l'entrée cible ; null si non orienté. |
| `inverseLabelFr` | string | non | Libellé français vu depuis l'entrée cible ; null si le lien n'est pas orienté. |
| `labelAr` | string | non | Libellé arabe vu depuis l'entrée source ; null s'il n'y en a pas : afficher alors labelFr. |
| `labelEn` | string | non | Libellé anglais vu depuis l'entrée source. |
| `labelFr` | string | non | Libellé français vu depuis l'entrée source. |
| `lineStyle` | `solid` \| `long_dash` \| `short_dash` \| `dotted` \| `thin` \| `double` | non | Style de trait conseillé pour le graphe. |
| `sortOrder` | integer (int32) | non | Rang d'affichage, croissant ; la liste est déjà triée dans cet ordre. |

### <a id="schema-listdto"></a>ListDto

Entrées du vocabulaire de l'annuaire.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `items` | [ItemDto](#schema-itemdto)[] | non | Entrées, actives ou non, par type puis rang puis libellé français quand les deux types sont listés. |

### <a id="schema-loginrequest"></a>LoginRequest

Identifiants de connexion ; otp seulement si la 2FA est active.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `email` | string | oui | Adresse e-mail du compte (254 caractères au maximum). |
| `otp` | string | non | Code TOTP à 6 chiffres ou code de secours (32 caractères au maximum). À envoyer seulement si la 2FA est active ; s'il manque, la réponse est 202 otpRequired. |
| `password` | string | oui | Mot de passe du compte (200 caractères au maximum). |
| `rememberMe` | boolean | non | true pour une session de 30 jours (cookie persistant) au lieu de 12 h d'inactivité. Absent = false. |

### <a id="schema-meresponse"></a>MeResponse

Praticien connecté, tel qu'ouvert par la session.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `displayName` | string | non | Nom affiché (précédé de Dr pour un psychiatre). |
| `email` | string | non | Adresse e-mail du compte. |
| `id` | string (uuid) | non | Identifiant du praticien. |
| `passwordChangeRequired` | boolean | non | Vrai tant que le mot de passe à usage unique d'un compte créé par make admin n'a pas été remplacé via POST /api/auth/password/change (G Q5) ; faux sinon. Lecture seule. |
| `profession` | `psychologist` \| `psychiatrist` \| `coach` | non | Profession : psychologist, psychiatrist ou coach. |
| `role` | `practitioner` \| `admin` | non | Rôle du compte, relu en base : admin pour un administrateur, practitioner pour tous les autres. Lecture seule. |
| `tenantId` | string (uuid) | non | Identifiant du cabinet (tenant) du praticien ; toutes ses données y sont rattachées. |
| `twoFactorEnabled` | boolean | non | Vrai si la double authentification est active (activation vérifiée par POST /api/me/2fa/verify, pas encore désactivée). Lecture seule. |
| `verificationStatus` | `email_pending` \| `docs_pending` \| `under_review` \| `approved` \| `needs_more` \| `rejected` \| `suspended` \| `closed` | non | Statut de vérification du praticien lors de l'ouverture de la session : email_pending, docs_pending, under_review, approved, needs_more, rejected, suspended ou closed (GET /api/auth/session le relit à jour). |

### <a id="schema-mesecurityresponse"></a>MeSecurityResponse

Sécurité du compte : sessions actives et dernière connexion.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `lastLogin` | [LastLoginResponse](#schema-lastloginresponse) | non | Connexion précédente : la dernière connexion réussie (POST /api/auth/login) antérieure à l'ouverture de la session courante, sans compter celle-ci. null à la toute première connexion du compte (une session ouverte par confirmation d'e-mail n'est pas une connexion et lit la dernière connexion antérieure) ou pour une session ouverte avant cette fonction. |
| `sessions` | [ActiveSessionResponse](#schema-activesessionresponse)[] | non | Sessions non expirées du praticien (les siennes uniquement), la plus récemment utilisée d'abord. Contient toujours la session courante. |

### <a id="schema-mergeemotionrequest"></a>MergeEmotionRequest

Cible d'une fusion d'émotions.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `targetCode` | string | oui | Code de l'émotion active qui absorbe la source : une émotion globale ou une autre émotion personnalisée du praticien. Obligatoire, différent de la source. |

### <a id="schema-mergetagrequest"></a>MergeTagRequest

Cible d'une fusion de tags.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `targetId` | string (uuid) | oui | Identifiant du tag actif du praticien qui absorbe le tag source ; obligatoire, différent de la source. |

### <a id="schema-mergeview"></a>MergeView

Fusion d'une émotion personnalisée dans une autre, annulable pendant 30 jours.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `affectedCount` | integer (int32) | non | Nombre de ressentis dont l'émotion est passée de la source à la cible. |
| `id` | string (uuid) | non | Identifiant de la fusion, à fournir pour l'annuler. |
| `mergedAt` | string (date-time) | non | Date-heure de la fusion, UTC ISO 8601. |
| `sourceCode` | string | non | Code de l'émotion personnalisée absorbée (désormais inactive). |
| `targetCode` | string | non | Code de l'émotion qui a absorbé la source. |
| `undoUntil` | string (date-time) | non | Date-heure limite d'annulation (30 jours après la fusion), UTC ISO 8601. |
| `undoneAt` | string (date-time) | non | Date-heure de l'annulation, UTC ISO 8601 ; null tant que la fusion n'a pas été annulée. |

### <a id="schema-narrativedto"></a>NarrativeDto

Résumé rédigé par règles (jusqu'à 5 phrases, chacune omise si ses données manquent, sans IA), dans la langue de la requête (Accept-Language : français par défaut, anglais si demandé). Quand Accept-Language demande l'arabe (ar), ce texte est rendu en français (G Q102) ; le passage à l'arabe est proposé pour un second temps.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `attention` | string | non | Point d'attention issu des drapeaux actifs ; null sans drapeau. Le mot « risque » n'apparaît jamais. |
| `sentences` | string[] | non | Phrases dans l'ordre : cadre du suivi, tendance, situations ouvertes, événement non commenté, traitement en cours ; chacune est omise si ses données manquent (liste éventuellement vide). |

### <a id="schema-opensessiondto"></a>OpenSessionDto

Séance ouverte (non clôturée).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `entryId` | string (uuid) | non | Identifiant de l'entrée séance. |
| `startedAt` | string (date-time) | non | Début de la séance (occurred_from), UTC ISO 8601. |

### <a id="schema-otprequireddto"></a>OtpRequiredDto

Réponse 202 sans job créé : le mot de passe est correct, la double authentification est active et aucun code n'a été fourni. Renvoyer la même requête avec otp.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `otpRequired` | boolean | non | Toujours vrai : un code de double authentification est requis. |

### <a id="schema-otprequiredresponse"></a>OtpRequiredResponse

Réponse 202 : le mot de passe est correct, la double authentification est active et le code manque. Renvoyer la même requête avec le champ otp.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `otpRequired` | boolean | non | Toujours true. |

### <a id="schema-overviewdto"></a>OverviewDto

Synthèse clinique d'un patient pour une fenêtre (30d, 90d ou 12m) : faits clés, situations actives, tendance, émotions dominantes, ressentis, brouillons, activité récente, résumé rédigé et séances récentes.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `activeSituations` | [ActiveSituationDto](#schema-activesituationdto)[] | non | Situations en cours (sans fin connue), triées par nombre de liens décroissant ; liste vide s'il n'y en a pas. |
| `computedAt` | string (date-time) | non | Date-heure du calcul de la projection, UTC ISO 8601 (jamais d'un jour UTC antérieur à aujourd'hui). |
| `drafts` | [DraftsDto](#schema-draftsdto) | non | Brouillons en attente et séance ouverte. |
| `emotions` | [EmotionsDto](#schema-emotionsdto) | non | Émotions dominantes de la fenêtre. |
| `facts` | [OverviewFactsDto](#schema-overviewfactsdto) | non | Faits clés du dossier, indépendants de la fenêtre. |
| `feelings` | [FeelingsDto](#schema-feelingsdto) | non | Ressentis réels de la fenêtre : un point par ressenti, une série par émotion. |
| `narrative` | [NarrativeDto](#schema-narrativedto) | non | Résumé « En bref » rédigé par règles (sans IA), dans la langue d'Accept-Language. Quand Accept-Language demande l'arabe (ar), ce texte est rendu en français (G Q102) ; le passage à l'arabe est proposé pour un second temps. |
| `recentActivity` | [RecentActivityItemDto](#schema-recentactivityitemdto)[] | non | 10 dernières entrées non archivées saisies ou corrigées, de la plus récente à la plus ancienne, lues en direct (hors projection) ; entrées privées incluses. |
| `recentSessions` | [RecentSessionDto](#schema-recentsessiondto)[] | non | 5 dernières séances non archivées, de la plus récente à la plus ancienne ; la plus récente porte son compte rendu entier. |
| `sinceLastSession` | [SinceLastSessionDto](#schema-sincelastsessiondto) | non | Entrées saisies depuis la dernière séance clôturée. |
| `sourceRev` | integer (int64) | non | Révision du dossier (patient.clinical_rev) au moment du calcul : compteur croissant, utile pour détecter un changement. |
| `trend` | [TrendDto](#schema-trenddto) | non | Courbe d'intensité et repères de la fenêtre. |
| `window` | `30d` \| `90d` \| `12m` | non | Fenêtre appliquée à trend, emotions et feelings. |

### <a id="schema-overviewfactsdto"></a>OverviewFactsDto

Faits clés du patient.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `activeMedications` | [ActiveMedicationDto](#schema-activemedicationdto)[] | non | Médicaments en cours (fin ni connue ni passée), une ligne par molécule, du plus récent au plus ancien ; liste vide s'il n'y en a pas. |
| `age` | integer (int32) | non | Âge en années révolues aujourd'hui ; null si la date de naissance n'est pas renseignée. |
| `flags` | [OverviewFlagDto](#schema-overviewflagdto)[] | non | Drapeaux actifs (non levés), du plus ancien au plus récent. |
| `followedSince` | string (date) | non | Date de début du suivi AAAA-MM-JJ : follow_up.since de la fiche si elle est valide, sinon la date de création du dossier. |
| `sessionCount` | integer (int32) | non | Nombre de séances non archivées. |

### <a id="schema-overviewflagdto"></a>OverviewFlagDto

Drapeau actif posé à la main sur le dossier.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `kind` | `watch` \| `risk` \| `shared_care` | non | Nature : watch = à surveiller, risk = risque, shared_care = suivi partagé. |
| `reason` | string | non | Raison saisie ; null si aucune (toujours renseignée pour watch). |
| `setAt` | string (date-time) | non | Date-heure de pose, UTC ISO 8601. |

### <a id="schema-passwordchangerequest"></a>PasswordChangeRequest

Changement de mot de passe sans session : e-mail et mot de passe actuel prouvent l'identité (compte de bootstrap à mot de passe à usage unique, ou changement volontaire). otp seulement si la 2FA est active.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `currentPassword` | string | oui | Mot de passe actuel (200 caractères au maximum). |
| `email` | string | oui | Adresse e-mail du compte (254 caractères au maximum). |
| `newPassword` | string | oui | Nouveau mot de passe (200 caractères au maximum) : politique de mot de passe, différent de l'actuel (422 PASSWORD_POLICY ou PASSWORD_UNCHANGED). |
| `otp` | string | non | Code TOTP à 6 chiffres ou code de secours (32 caractères au maximum), requis si la 2FA est active ; s'il manque, la réponse est 202 otpRequired. |

### <a id="schema-passwordresetconfirmrequest"></a>PasswordResetConfirmRequest

Nouveau mot de passe choisi à partir du lien de réinitialisation.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `password` | string | oui | Nouveau mot de passe (200 caractères au maximum), soumis à la politique de mot de passe (422 PASSWORD_POLICY sinon ; le jeton n'est alors pas consommé). |
| `token` | string | oui | Jeton à usage unique reçu par e-mail, valable 30 minutes (200 caractères au maximum). |

### <a id="schema-passwordresetrequest"></a>PasswordResetRequest

Demande d'envoi d'un lien de réinitialisation du mot de passe.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `email` | string (email) | oui | Adresse e-mail du compte (254 caractères au maximum). |

### <a id="schema-patchentryrequest"></a>PatchEntryRequest

Correction partielle d'une entrée : un champ absent est inchangé ; occurred et tags sont remplacés en entier ; un bloc de détail est fusionné champ par champ avec le détail courant et doit correspondre au type de l'entrée (DETAIL_NOT_ALLOWED sinon). Dans la fenêtre de grâce de 1 h 15 la modification est faite en place, sinon elle crée une nouvelle version. Le type ne se modifie pas. authorType et submissionId sont refusés (UNKNOWN_FIELD), links aussi (NOT_SUPPORTED_ON_PATCH).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `body` | string | non | Nouveau texte. Une note ne peut pas perdre son texte (REQUIRED). |
| `feeling` | [EntryFeelingRequest](#schema-entryfeelingrequest) | non | Détail du ressenti à fusionner (entrée de type feeling). |
| `medication` | [EntryMedicationRequest](#schema-entrymedicationrequest) | non | Détail du médicament à fusionner (entrée de type medication). |
| `occurred` | [EntryOccurredRequest](#schema-entryoccurredrequest) | non | Nouveau moment de l'entrée, remplacé en entier. |
| `reason` | string | non | Motif de la correction, conservé sur la nouvelle version. Sans effet quand la modification est faite en place pendant la fenêtre de grâce. |
| `session` | [EntrySessionRequest](#schema-entrysessionrequest) | non | Détail de la séance à fusionner (entrée de type session). |
| `status` | `draft` \| `final` | non | Nouveau statut : draft ou final. Autre valeur : INVALID_VALUE. |
| `tags` | string[] | non | Nouveaux libellés de tags, remplaçant la liste actuelle (UNKNOWN_TAG sur tags[i] si un libellé n'existe pas). Un changement de tags seul ne crée jamais de version. |
| `title` | string | non | Nouveau titre. Un event ou une situation ne peut pas perdre son titre (REQUIRED). |
| `visibility` | `private` \| `clinical` | non | Nouvelle visibilité : private ou clinical. Autre valeur : INVALID_VALUE. |

### <a id="schema-patchrequest"></a>PatchRequest

Modification partielle d'une entrée : un champ absent reste inchangé. Le code et le type ne se modifient pas.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `active` | boolean | non | false pour désactiver l'entrée (409 VOCABULARY_IN_USE si une fiche publiée l'utilise), true pour la réactiver. |
| `labelAr` | string | non | Nouveau libellé arabe, 120 caractères au plus ; chaîne vide : efface le libellé arabe. |
| `labelEn` | string | non | Nouveau libellé anglais, 120 caractères au plus ; chaîne vide : efface le libellé anglais. |
| `labelFr` | string | non | Nouveau libellé français, non vide, 120 caractères au plus. |
| `sortOrder` | integer (int32) | non | Nouveau rang d'affichage dans le type, de 0 à 32767. |

### <a id="schema-patientappointmentsdto"></a>PatientAppointmentsDto

Rendez-vous actifs d'un patient à partir d'un instant, et les valeurs à préremplir pour en créer un nouveau.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `appointments` | [AppointmentDto](#schema-appointmentdto)[] | non | Rendez-vous actifs (planned, tentative) du praticien courant pour ce patient, non terminés à l'instant from, triés par début. |
| `defaults` | [AppointmentDefaultsDto](#schema-appointmentdefaultsdto) | non | Défauts de création d'un rendez-vous pour ce patient. |

### <a id="schema-patientbillingdto"></a>PatientBillingDto

Où en est la facturation d'un patient. Montants en centimes d'euro entiers ; retard au jour de Europe/Paris.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `balanceDue` | integer (int64) | non | Somme des restes dus de ses factures émises. |
| `billableCount` | integer (int32) | non | Nombre de ses séances à facturer. |
| `dueInvoiceCount` | integer (int32) | non | Nombre de ses factures émises avec un reste dû. |
| `nextDueOn` | string (date) | non | Échéance la plus proche d'une facture avec un reste dû (la plus ancienne, donc une échéance passée si une facture est en retard). Null sans reste dû. |
| `patient` | [BillingPatientRefDto](#schema-billingpatientrefdto) | non | Le patient. |
| `rate` | integer (int32) | non | Tarif commun en centimes : son tarif, sinon le prix de la prestation par défaut. Null si rateSource vaut none. |
| `rateSource` | `patient` \| `service` \| `none` | non | Origine du tarif : patient, service ou none (session n'apparaît pas ici : aucun montant fixé sur une séance n'entre dans le tarif commun). |
| `recipient` | [PatientBillingRecipientDto](#schema-patientbillingrecipientdto) | non | Destinataire par défaut d'une nouvelle facture. |

### <a id="schema-patientbillingrecipientdto"></a>PatientBillingRecipientDto

Destinataire qu'aurait une nouvelle facture : le tiers payeur du profil de facturation s'il est renseigné, sinon le patient avec l'adresse de son profil.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `addressLines` | string | non | Adresse, lignes séparées par des sauts de ligne. Null sans adresse. |
| `name` | string | non | Nom du destinataire. |

### <a id="schema-patientdto"></a>PatientDto

Fiche d'un patient du praticien connecté, avec ses drapeaux actifs et ses tags. Chaque modification par PATCH incrémente currentVersion et archive un instantané consultable via GET /api/patients/{id}/versions.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `archivedAt` | string (date-time) | non | Date-heure d'archivage, UTC ISO 8601 ; null tant que le patient est actif. |
| `birthDate` | string (date) | non | Date de naissance AAAA-MM-JJ ; null si non renseignée. Passée et de moins de 120 ans. |
| `context` | object | non | Contexte de vie du patient : objet JSON libre dont les clés et valeurs sont définies par le client (par exemple activity). Objet vide si rien n'est renseigné. |
| `createdAt` | string (date-time) | non | Date-heure de création, UTC ISO 8601. |
| `currentVersion` | integer (int32) | non | Numéro de la version courante de la fiche : 1 à la création, +1 à chaque modification par PATCH. |
| `displayName` | string | non | Nom affiché dans toute l'application (obligatoire, espaces de bord retirés). |
| `email` | string | non | Adresse e-mail, texte libre ; null si non renseignée. |
| `firstName` | string | non | Prénom ; null si non renseigné. |
| `flags` | [FlagDto](#schema-flagdto)[] | non | Drapeaux actifs, du plus ancien au plus récent ; liste vide si aucun. |
| `followUp` | object | non | Cadre du suivi : objet JSON libre dont les clés et valeurs sont définies par le client (par exemple rhythm). Objet vide si rien n'est renseigné. |
| `id` | string (uuid) | non | Identifiant du patient. |
| `lastName` | string | non | Nom de famille ; null si non renseigné. |
| `phone` | string | non | Téléphone, texte libre ; null si non renseigné. |
| `pronoun` | string | non | Pronom d'adresse libre ; null si non renseigné. |
| `tags` | [TagDto](#schema-tagdto)[] | non | Tags du patient ; liste vide si aucun. |
| `updatedAt` | string (date-time) | non | Date-heure de dernière modification, UTC ISO 8601. |

### <a id="schema-patientpage"></a>PatientPage

Page de patients, paginée par curseur opaque.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `items` | [PatientDto](#schema-patientdto)[] | non | Patients de la page, dans l'ordre du paramètre sort. |
| `nextCursor` | string | non | Curseur opaque à renvoyer tel quel dans le paramètre cursor pour obtenir la page suivante ; null sur la dernière page. |

### <a id="schema-patientprofiledto"></a>PatientProfileDto

Profil 360 complet d'un patient, pour l'onglet : toutes les informations actives, sans pagination (500 au plus).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `items` | [PatientProfileItemDto](#schema-patientprofileitemdto)[] | non | Informations actives, triées par rubrique (history, family, health, values_goals) ; dans history, periodYear croissant (sans année en dernier) puis createdAt ; ailleurs, createdAt croissant. Liste vide si le profil est vide. |
| `patientId` | string (uuid) | non | Identifiant du patient. |

### <a id="schema-patientprofileitemdto"></a>PatientProfileItemDto

Information du Profil 360 d'un patient : ce qui décrit la personne, hors séance. Elle n'appartient à aucune séance et se corrige sur place, sans historique.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `category` | `history` \| `family` \| `health` \| `values_goals` | non | Rubrique : history = Histoire et souvenirs, family = Famille et entourage, health = Santé et antécédents, values_goals = Valeurs et projets. |
| `createdAt` | string (date-time) | non | Date-heure de création, UTC ISO 8601. |
| `detail` | string | non | Seconde ligne facultative (précision, citation), 2 000 caractères au plus ; null si aucune. |
| `id` | string (uuid) | non | Identifiant de l'information. |
| `periodLabel` | string | non | Période libre, affichée telle quelle et jamais interprétée (history seulement) ; null si aucune ou hors history. |
| `periodYear` | integer (int32) | non | Année de tri du fil chronologique, 1900 à 2100 (history seulement) ; null si aucune ou hors history. |
| `title` | string | non | L'information elle-même, 200 caractères au plus. |
| `updatedAt` | string (date-time) | non | Date-heure de la dernière correction (égale à createdAt si jamais corrigée), UTC ISO 8601. |

### <a id="schema-paymentjournalitemdto"></a>PaymentJournalItemDto

Paiement ou remboursement du journal, avec son patient et partial. Montant en centimes d'euro entiers, toujours positif (un remboursement se reconnaît à kind).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer (int64) | non | Montant en centimes. |
| `cancelledAt` | string (date-time) | non | Instant d'annulation, ISO 8601 UTC. Null si le paiement vaut. |
| `id` | string (uuid) | non | Identifiant du paiement. |
| `invoiceId` | string (uuid) | non | Facture payée (ou avoir remboursé). |
| `invoiceNumber` | string | non | Numéro de la facture (ou de l'avoir d'un remboursement). |
| `kind` | `payment` \| `refund` | non | Nature : payment ou refund. |
| `mode` | string | non | Mode : cash, cheque, transfer, card ou other. |
| `note` | string | non | Note. Null sans note. |
| `partial` | boolean | non | true : paiement qui ne solde pas la facture (montant inférieur à ce qui restait dû juste avant lui : total moins avoirs moins les paiements non annulés reçus avant lui). Toujours false pour un remboursement. |
| `patient` | [BillingPatientRefDto](#schema-billingpatientrefdto) | non | Patient de la facture. |
| `receivedOn` | string (date) | non | Date de réception (AAAA-MM-JJ). |
| `reference` | string | non | Référence (numéro de chèque…). Null sans référence. |

### <a id="schema-paymentmodetotaldto"></a>PaymentModeTotalDto

Somme nette d'un mode sur la période, remboursements déduits.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer (int64) | non | Montant net en centimes. |
| `mode` | string | non | Mode : cash, cheque, transfer, card ou other. |

### <a id="schema-paymentpagedto"></a>PaymentPageDto

Une page du journal : date de réception décroissante, puis identifiant décroissant ; totaux de toute la période.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `items` | [PaymentJournalItemDto](#schema-paymentjournalitemdto)[] | non | Paiements et remboursements de la page, annulés compris. |
| `nextCursor` | string | non | Curseur opaque de la page suivante (paramètre cursor). Null sur la dernière page. |
| `totals` | [PaymentTotalsDto](#schema-paymenttotalsdto) | non | Totaux de toute la période. |

### <a id="schema-paymenttotalsdto"></a>PaymentTotalsDto

Totaux de toute la période (pas de la page) : paiements annulés exclus, remboursements déduits ; le filtre de mode s'applique.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer (int64) | non | Montant net en centimes : paiements moins remboursements. |
| `byMode` | [PaymentModeTotalDto](#schema-paymentmodetotaldto)[] | non | Montant net par mode, modes présents sur la période seulement, dans l'ordre transfer, cheque, cash, card, other. |
| `paymentCount` | integer (int32) | non | Nombre de paiements. |
| `refundCount` | integer (int32) | non | Nombre de remboursements. |

### <a id="schema-preferences"></a>Preferences

Préférences à plat du compte : 21 clés connues, aux noms pointés (par exemple "overview.view"), jamais imbriquées les unes dans les autres (seule la valeur de booking.windows est une liste d'objets). En lecture, les 21 clés sont toujours présentes (valeur enregistrée, sinon défaut selon la profession). En PATCH, toutes les clés sont optionnelles : null remet la clé à son défaut, une clé inconnue est ignorée. Les bornes de la journée de l'agenda doivent rester cohérentes : agenda.dayEndHour strictement supérieur à agenda.dayStartHour, sinon 422 OUT_OF_RANGE sur agenda.dayEndHour. Aucune règle croisée entre les clés booking.*.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `agenda.dayEndHour` | integer (int32) | non | Dernière heure affichée dans la grille de l'agenda (entier de 1 à 24), strictement supérieure à agenda.dayStartHour après fusion. Hors bornes ou non supérieure au début : 422 OUT_OF_RANGE. Défaut : 19. |
| `agenda.dayStartHour` | integer (int32) | non | Première heure affichée dans la grille de l'agenda (entier de 0 à 23). Hors bornes : 422 OUT_OF_RANGE. Défaut : 8. |
| `agenda.defaultView` | `day` \| `week` \| `month` \| `list` | non | Vue ouverte par défaut dans l'agenda : day = jour, week = semaine, month = mois, list = liste. Défaut : week. |
| `agenda.workingDays` | integer (int32)[] | non | Jours travaillés affichés dans l'agenda : tableau d'entiers de 1 (lundi) à 7 (dimanche), sans doublon, au moins un jour, dans l'ordre enregistré (jour hors 1–7 : 422 OUT_OF_RANGE ; doublon, liste vide ou autre type : 422 INVALID_VALUE). Défaut : [1,2,3,4,5,6]. |
| `booking.confirmation` | `manual` \| `auto` | non | Confirmation des demandes de rendez-vous en ligne : manual = le praticien accepte chaque demande, auto = rendez-vous confirmé dès que le demandeur a vérifié son e-mail. Autre valeur : 422 INVALID_VALUE. Défaut : manual. |
| `booking.enabled` | boolean | non | true si le praticien propose la prise de rendez-vous en ligne sur sa fiche publique. Elle n'est réellement offerte que s'il existe au moins une plage (booking.windows) et si le profil est publié et le praticien approuvé ; true sans plage est accepté. Autre type qu'un booléen : 422 INVALID_VALUE. Défaut : false. |
| `booking.horizonDays` | integer (int32) | non | Horizon, en jours, au-delà duquel aucun créneau n'est proposé : entier de 7 à 90. Hors bornes : 422 OUT_OF_RANGE ; non entier : 422 INVALID_VALUE. Défaut : 28. |
| `booking.minNoticeHours` | integer (int32) | non | Délai minimal, en heures, entre la demande et le début du créneau : entier de 1 à 168. Hors bornes : 422 OUT_OF_RANGE ; non entier : 422 INVALID_VALUE. Défaut : 24. |
| `booking.modalities` | `in_person` \| `video` \| `phone`[] | non | Modalités proposées en ligne : liste non vide, sans doublon, parmi in_person (au cabinet), video (visio) et phone (téléphone), dans l'ordre enregistré. Liste vide, doublon, autre valeur ou autre type : 422 INVALID_VALUE. Défaut : ["in_person"]. |
| `booking.slotDurationMin` | integer (int32) | non | Durée d'un créneau proposé en ligne, en minutes : entier de 15 à 180, multiple de 5. Hors bornes ou non multiple de 5 : 422 OUT_OF_RANGE ; non entier : 422 INVALID_VALUE. Défaut : 60. |
| `booking.timezone` | string | non | Fuseau horaire des plages : identifiant de la base IANA (tz) connu de java.time (par exemple Europe/Paris, America/Montreal). Décalage (+02:00, UTC+1), nom incomplet (Paris) ou autre type : 422 INVALID_VALUE. Défaut : Europe/Paris. |
| `booking.windows` | [BookingWindow](#schema-bookingwindow)[] | non | Plages hebdomadaires ouvertes à la prise de rendez-vous en ligne, 21 au plus, renvoyées triées par jour puis par début. Deux plages du même jour ne se chevauchent pas (09:00–12:00 puis 12:00–14:00 sont contiguës, donc admises). Plus de 21 plages : 422 OUT_OF_RANGE ; plage mal formée, champ manquant ou inconnu, chevauchement ou autre type : 422 INVALID_VALUE. Liste vide admise. Défaut : []. |
| `entries.defaultVisibility` | `clinical` \| `private` | non | Visibilité proposée par défaut pour une nouvelle entrée : clinical = clinique, private = privée. Défaut : clinical. |
| `entryTypes.medicationVisible` | boolean | non | true si le type d'entrée « médication » est proposé à la saisie. Défaut : true pour un psychiatre, false sinon. |
| `locale` | `fr` \| `en` \| `ar` | non | Langue de l'interface : fr (français), en (anglais) ou ar (arabe). Défaut : fr. |
| `overview.view` | `simple` \| `complete` | non | Vue d'ensemble du dossier : simple = version condensée, complete = version détaillée. Défaut : simple. |
| `overview.window` | `30d` \| `90d` \| `12m` | non | Fenêtre de temps de la vue d'ensemble : 30d = 30 jours, 90d = 90 jours, 12m = 12 mois. Défaut : 90d. |
| `sessions.defaultDurationMin` | integer (int32) | non | Durée proposée par défaut pour une séance, en minutes (entier de 15 à 180). Défaut : 60. |
| `theme` | `light` \| `soft` \| `dark` \| `system` | non | Thème visuel de l'application : light = clair, soft = doux, dark = sombre, system = celui du système. Défaut : light. |
| `timeline.groupBy` | `session` \| `month` \| `chronological` | non | Regroupement de la chronologie : session = par séance, month = par mois, chronological = liste chronologique sans regroupement. Défaut : session. |
| `vocabulary.subjectLabel` | `patient` \| `client` | non | Mot employé pour désigner la personne suivie : patient ou client. Défaut : client pour un coach, patient sinon. |

### <a id="schema-problemdetail"></a>ProblemDetail

Corps de toute réponse d'erreur (application/problem+json, RFC 9457). Les champs type, title, status, detail et code sont toujours présents ; errors[] et les champs complémentaires (retryAfterSeconds, existingLinkId, allowedLinkTypes, missing, pendingDocuments, usedByPublishedProfiles, suggestedEmotion) seulement pour les codes indiqués.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `allowedLinkTypes` | object[] | non | Types de lien autorisés pour ce couple d'entrées ; présent quand le code de champ est LINK_TYPE_NOT_ALLOWED. Objets {code, label} sur les routes de liens (POST /api/entries/{id}/links, PATCH /api/links/{id}) ; simples codes (chaînes) dans le 422 de POST /api/patients/{id}/entries. |
| `code` | string | oui | Code d'erreur stable, en MAJUSCULES_SOULIGNÉES, indépendant de la langue : c'est lui que le client teste. Codes transverses dans la description générale, codes métier sur chaque opération. |
| `detail` | string | oui | Explication lisible destinée à l'utilisateur ; générique pour les erreurs 5xx (jamais de message interne). |
| `errors` | [FieldProblem](#schema-fieldproblem)[] | non | Erreurs par champ ; présentes sur les 422 (VALIDATION_FAILED ou code métier de champ comme SESSION_REQUIRED), sur les 400 de paramètre (BAD_REQUEST, INVALID_PARAMETERS, SEARCH_BAD_REQUEST, OVERVIEW_BAD_REQUEST) et sur le 409 ENTRY_ARCHIVED des liens ; absentes sinon. |
| `existingLinkId` | string (uuid) | non | Identifiant du lien déjà existant ; présent sur 409 LINK_EXISTS. |
| `instance` | string (uri) | non | Chemin de la requête en erreur ; absent pour les erreurs des filtres. |
| `missing` | string[] | non | Éléments manquants pour l'action demandée : champs du profil (409 PROFILE_INCOMPLETE) ou justificatifs (409 VERIFICATION_INCOMPLETE). |
| `pendingDocuments` | string (uuid)[] | non | Identifiants des justificatifs encore en attente de qualification ; présent sur 409 ADMIN_APPROVAL_INCOMPLETE. |
| `retryAfterSeconds` | integer (int64) | non | Secondes avant nouvel essai ; présent sur 429 RATE_LIMITED et sur les 423 de verrouillage d'authentification, avec l'en-tête Retry-After. |
| `status` | integer (int32) | oui | Statut HTTP de la réponse, répété dans le corps. |
| `suggestedEmotion` | object | non | Émotion du vocabulaire dont le libellé est identique au tag demandé (forme EmotionView) ; présent sur 422 TAG_IS_EMOTION de POST et PATCH /api/tags. |
| `title` | string | oui | Titre court : libellé HTTP en anglais (Not Found) ou titre métier ; ne pas l'afficher, utiliser code. |
| `type` | string (uri) | oui | Type de problème (RFC 9457) ; toujours about:blank dans PsyMate. |
| `usedByPublishedProfiles` | integer (int32) | non | Nombre de fiches publiées qui utilisent encore l'entrée de vocabulaire ; présent sur 409 VOCABULARY_IN_USE. |

### <a id="schema-professionalinfodto"></a>ProfessionalInfoDto

Informations professionnelles du praticien, telles qu'enregistrées.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `address` | [AddressDto](#schema-addressdto) | non | Adresse du cabinet ; ses champs valent null si absents. |
| `phone` | string | non | Téléphone, tel que saisi ; null si non renseigné. |
| `professionalNumber` | string | non | Numéro professionnel (ADELI, RPPS ou autre) ; null si non renseigné. |
| `remoteOnly` | boolean | non | true si le praticien exerce uniquement à distance (visio) : l'adresse n'est pas exigée. |

### <a id="schema-professionalinforequest"></a>ProfessionalInfoRequest

Mise à jour partielle des informations professionnelles : un champ absent ou null est inchangé, une chaîne vide efface le champ, toute autre valeur est contrôlée.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `address` | [AddressDto](#schema-addressdto) | non | Adresse du cabinet, champ par champ (200 caractères au maximum chacun). Absente : adresse inchangée. |
| `phone` | string | non | Téléphone : 6 à 30 caractères parmi chiffres, + espace ( ) . et tiret. Vide : effacé. |
| `professionalNumber` | string | non | Numéro professionnel : 4 à 20 caractères parmi lettres, chiffres, espace et tiret. Vide : effacé. |
| `remoteOnly` | boolean | non | true pour exercer uniquement à distance. Absent ou null : inchangé. |

### <a id="schema-profiledto"></a>ProfileDto

Profil d'annuaire du praticien connecté, tel qu'il le voit (tous les champs, y compris ceux masqués au public par les interrupteurs show*).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `address` | string | non | Adresse postale du cabinet en texte libre ; null si vide. |
| `audiences` | string[] | non | Codes de publics accueillis, parmi ceux de GET /api/vocabulary/directory (adults, young_adults, adolescents, children, couples_families). Liste vide si aucun. |
| `availability` | `accepting` \| `waitlist` \| `closed` \| `unknown` | non | Disponibilité : accepting (accepte de nouveaux patients), waitlist (liste d'attente), closed (complet), unknown (non renseignée, valeur par défaut). |
| `bio` | string | non | Présentation libre, 1 200 caractères au plus ; null si vide. |
| `city` | string | non | Ville ; null si vide. |
| `contactEmail` | string | non | E-mail de contact public ; null si vide. |
| `contactPhone` | string | non | Téléphone de contact ; null si vide. |
| `country` | string | non | Code pays ISO 3166-1 alpha-2 en majuscules ; FR par défaut. |
| `displayName` | string | non | Nom affiché dans l'annuaire. |
| `fees` | string | non | Tarifs, texte libre de 500 caractères au plus ; null si vide. |
| `languages` | string[] | non | Langues de consultation, codes ISO 639-1 (fr, en…). Liste vide si aucune. |
| `modalities` | string[] | non | Modalités de consultation : in_person (au cabinet), video, home (à domicile). Liste vide si aucune. |
| `nextSlotAt` | string (date) | non | Date du prochain créneau disponible, AAAA-MM-JJ ; null si inconnue. |
| `photoAssetKey` | string | non | Clé interne de stockage de la photo traitée ; null si aucune photo. Sert seulement à savoir si une photo existe. |
| `postalCode` | string | non | Code postal ; null si vide. |
| `profession` | string | non | Profession du praticien, lue depuis son compte : psychologist, psychiatrist ou coach. Lecture seule. |
| `published` | boolean | non | true si le profil est visible dans l'annuaire public. Lecture seule : change uniquement par publish et unpublish. |
| `publishedAt` | string (date-time) | non | Date de la dernière publication, ISO 8601 UTC ; conservée après dépublication ; null si jamais publié. |
| `responseDelay` | string | non | Délai de réponse annoncé, texte libre ; null si vide. |
| `showAddress` | boolean | non | true pour afficher publiquement address. |
| `showEmail` | boolean | non | true pour afficher publiquement contactEmail. |
| `showPhone` | boolean | non | true pour afficher publiquement contactPhone. |
| `showProfessionalNumber` | boolean | non | true pour afficher publiquement le numéro professionnel du compte. |
| `slug` | string | non | Adresse publique du profil, unique, dérivée du nom affiché à la création ; sert dans /api/public/directory/practitioners/{slug}. |
| `specialties` | string[] | non | Codes de spécialités, parmi ceux de GET /api/vocabulary/directory (8 au plus). Liste vide si aucune. |
| `titleLabel` | string | non | Intitulé libre affiché sous le nom ; null si vide. |
| `updatedAt` | string (date-time) | non | Date de dernière modification du profil, ISO 8601 UTC. |
| `websiteUrl` | string | non | Site web, adresse http ou https ; null si vide. |

### <a id="schema-publicappointmentdto"></a>PublicAppointmentDto

Rendez-vous pris en ligne, vu par le demandeur (lien de vérification ou de gestion). Ne porte ni le nom, ni l'e-mail, ni le téléphone du demandeur, ni aucune note.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `canCancel` | boolean | non | Vrai si le demandeur peut encore annuler : rendez-vous pending ou confirmed qui n'a pas commencé. |
| `cancelledBy` | `visitor` \| `practitioner` \| `expired` | non | Qui a annulé, quand status = cancelled : visitor (le demandeur), practitioner (refus ou annulation par le praticien), expired (demande sans réponse) ; null sinon. |
| `durationMin` | integer (int32) | non | Durée en minutes. |
| `endsAt` | string (date-time) | non | Fin du rendez-vous, instant UTC. |
| `manageToken` | string | non | Jeton du lien de gestion (/rendez-vous/gerer/{manageToken}). Renvoyé une seule fois, par la première vérification réussie ; null dans toute autre réponse. Seule son empreinte est gardée : il ne peut pas être renvoyé. |
| `modality` | `in_person` \| `video` \| `phone` | non | Modalité du rendez-vous. |
| `practitioner` | [PublicAppointmentPractitionerDto](#schema-publicappointmentpractitionerdto) | non |  |
| `startsAt` | string (date-time) | non | Début du rendez-vous, instant UTC. |
| `status` | `pending` \| `confirmed` \| `cancelled` \| `past` | non | État : pending (en attente de la réponse du praticien), confirmed (confirmé, à venir ou en cours), cancelled (annulé), past (passé : confirmé dont la fin est passée, ou séance tenue). |

### <a id="schema-publicappointmentpractitionerdto"></a>PublicAppointmentPractitionerDto

Praticien du rendez-vous : identité publique seulement.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `displayName` | string | non | Nom affiché sur la fiche publique ; null si la fiche n'est plus publiée ou si le praticien n'est plus approuvé. |
| `slug` | string | non | Adresse publique (slug) du praticien ; null si sa fiche n'est plus publiée ou s'il n'est plus approuvé. |

### <a id="schema-publicbookingdto"></a>PublicBookingDto

Prise de rendez-vous en ligne offerte par un praticien et ses réglages publics (G Q75) : ni les plages ouvertes, ni les rendez-vous, ni l'amplitude de travail.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `confirmation` | `manual` \| `auto` | non | Mode de confirmation : manual, le praticien confirme ou refuse chaque demande ; auto, le rendez-vous est confirmé dès la vérification de l'e-mail. |
| `displayName` | string | non | Nom affiché sur la fiche publique. |
| `horizonDays` | integer (int32) | non | Horizon, en jours : aucun créneau après la fin du jour aujourd'hui + horizonDays dans le fuseau du praticien. |
| `minNoticeHours` | integer (int32) | non | Délai minimal, en heures, entre maintenant et le début d'un créneau. |
| `modalities` | `in_person` \| `video` \| `phone`[] | non | Modalités offertes, jamais vide, dans l'ordre in_person, video, phone. |
| `slotDurationMin` | integer (int32) | non | Durée d'un créneau, en minutes (15 à 180). |
| `slug` | string | non | Adresse publique (slug) du praticien. |
| `timezone` | string | non | Fuseau IANA du praticien, dans lequel les créneaux s'affichent. |

### <a id="schema-publicprofile"></a>PublicProfile

Fiche publique complète d'un praticien publié. Les coordonnées (phone, email, address) et professionalNumber sont null si le praticien ne les affiche pas.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `address` | string | non | Adresse postale du cabinet ; null si le praticien ne l'affiche pas. |
| `audiences` | string[] | non | Codes de publics accueillis (référentiel GET /api/vocabulary/directory). Liste vide si aucun. |
| `availability` | `accepting` \| `waitlist` \| `closed` \| `unknown` | non | Disponibilité : accepting (accepte de nouveaux patients), waitlist (liste d'attente), closed (complet), unknown (non renseignée). |
| `bio` | string | non | Présentation complète, 1 200 caractères au plus ; null si vide. |
| `city` | string | non | Ville ; null si non renseignée. |
| `country` | string | non | Code pays ISO 3166-1 alpha-2. |
| `displayName` | string | non | Nom affiché. |
| `email` | string | non | E-mail de contact ; null si le praticien ne l'affiche pas. |
| `fees` | string | non | Tarifs, texte libre ; null si non renseignés. |
| `languages` | string[] | non | Langues de consultation, codes ISO 639-1. Liste vide si aucune. |
| `modalities` | string[] | non | Modalités de consultation : in_person, video, home. Liste vide si aucune. |
| `nextSlotAt` | string (date) | non | Date du prochain créneau disponible, AAAA-MM-JJ ; null si inconnue. |
| `phone` | string | non | Téléphone ; null si le praticien ne l'affiche pas. |
| `photoUrl` | string | non | URL de la photo ; null (aucune route publique ne sert encore les photos). |
| `postalCode` | string | non | Code postal ; null si non renseigné. |
| `profession` | string | non | Profession : psychologist, psychiatrist ou coach. |
| `professionalNumber` | string | non | Numéro professionnel ; null si le praticien ne l'affiche pas (ou n'en a pas). |
| `publishedAt` | string (date-time) | non | Date de publication du profil, ISO 8601 UTC. |
| `responseDelay` | string | non | Délai de réponse annoncé ; null si non renseigné. |
| `slug` | string | non | Adresse publique du praticien. |
| `specialties` | string[] | non | Codes de spécialités (référentiel GET /api/vocabulary/directory). Liste vide si aucune. |
| `titleLabel` | string | non | Intitulé libre affiché sous le nom ; null si vide. |
| `verified` | boolean | non | true si le dossier du praticien est approuvé par l'administration (badge vérifié). |
| `websiteUrl` | string | non | Site web ; null si non renseigné. |

### <a id="schema-publicslotdto"></a>PublicSlotDto

Créneau offert à la prise de rendez-vous en ligne : son début et sa fin, sans identifiant, sans raison ni nombre de places. Seuls les créneaux libres sont publiés.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `endsAt` | string (date-time) | non | Fin du créneau, UTC ISO 8601 : startsAt + slotDurationMin. |
| `startsAt` | string (date-time) | non | Début du créneau, UTC ISO 8601. |

### <a id="schema-publicslotsdto"></a>PublicSlotsDto

Créneaux offerts à la prise de rendez-vous en ligne sur une fenêtre de dates (G Q76).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `slots` | [PublicSlotDto](#schema-publicslotdto)[] | non | Créneaux offerts, instants UTC triés par début ; vide si aucun créneau n'est libre. |
| `timezone` | string | non | Fuseau IANA du praticien, dans lequel les dates from et to sont lues et les créneaux s'affichent. |

### <a id="schema-queuedto"></a>QueueDto

Page de la file de vérification. Tri par date de soumission (à défaut dernière mise à jour du compte), selon le paramètre sort.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `items` | [QueueItemDto](#schema-queueitemdto)[] | non | Dossiers de la page, dans l'ordre du tri demandé. |
| `nextCursor` | string | non | Curseur opaque à renvoyer dans le paramètre cursor pour la page suivante ; null sur la dernière page. |
| `total` | integer (int64) | non | Nombre de dossiers de la file qui respectent les filtres, toutes pages confondues : avec limit, il donne le nombre de pages. |

### <a id="schema-queueitemdto"></a>QueueItemDto

Ligne de la file de vérification : un dossier professionnel soumis, à traiter par un administrateur.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `city` | string | non | Ville du cabinet ; null si aucune adresse n'a été renseignée. |
| `displayName` | string | non | Nom d'affichage du praticien (prénom et nom). |
| `documentsCount` | integer (int32) | non | Nombre de justificatifs de vérification non retirés par le praticien, y compris ceux déjà purgés. |
| `missingHints` | string[] | non | Types de pièces obligatoires absents du dossier (parmi diploma et identity ; un justificatif purgé ne compte pas) ; liste vide si le dossier est complet. |
| `overdue` | boolean | non | Vrai si le dossier est en statut under_review depuis plus de 2 jours ouvrés après submittedAt ; toujours faux pour needs_more ou sans submittedAt. |
| `practitionerId` | string (uuid) | non | Identifiant du praticien dont le dossier est à vérifier. |
| `profession` | `psychologist` \| `psychiatrist` \| `coach` | non | Profession déclarée. |
| `submittedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la dernière soumission du dossier ; null si aucune soumission n'est journalisée. |

### <a id="schema-reactivatedto"></a>ReactivateDto

Résultat d'une réactivation de compte.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `decisionId` | string (uuid) | non | Identifiant de la décision de réactivation enregistrée. |
| `id` | string (uuid) | non | Identifiant du compte réactivé. |
| `verificationStatus` | `docs_pending` \| `under_review` \| `approved` \| `needs_more` | non | Statut de vérification rendu au compte : docs_pending pour un dossier refusé (le dossier doit être redéposé), sinon le statut d'avant la suspension (docs_pending, under_review, approved ou needs_more). |

### <a id="schema-reasonrequest"></a>ReasonRequest

Motif d'une suspension ou d'une réactivation manuelle.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `reason` | string | oui | Motif de l'action, de 20 à 4000 caractères après suppression des blancs de bord ; enregistré au journal (repris dans l'e-mail au praticien pour une suspension). Erreurs 422 : REQUIRED, TOO_SHORT, TOO_LONG. |

### <a id="schema-recentactivityitemdto"></a>RecentActivityItemDto

Entrée récente du dossier.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `entryId` | string (uuid) | non | Identifiant de l'entrée. |
| `occurredFrom` | string (date-time) | non | Début de l'événement concerné (occurred_from), UTC ISO 8601. |
| `occurredTo` | string (date-time) | non | Fin de l'événement concerné (occurred_to), UTC ISO 8601 ; null si ponctuel. |
| `recordedAt` | string (date-time) | non | Date-heure de saisie de l'entrée, UTC ISO 8601. |
| `sessionId` | string (uuid) | non | Identifiant de la séance de rattachement ; null pour une entrée de type session (une séance n'est rattachée à aucune séance). |
| `status` | `draft` \| `final` | non | État de l'entrée : draft = brouillon, final = validée. |
| `title` | string | non | Titre de la version courante ; null si l'entrée n'a pas de titre. |
| `type` | `note` \| `event` \| `situation` \| `feeling` \| `session` \| `medication` | non | Type d'entrée. |
| `version` | integer (int32) | non | Numéro de la version courante de l'entrée. |
| `visibility` | `private` \| `clinical` | non | Visibilité : private = réservée au praticien, clinical = dossier clinique. |

### <a id="schema-recentsessiondto"></a>RecentSessionDto

Séance récente ; seule la plus récente porte le compte rendu entier.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `closedAt` | string (date-time) | non | Date-heure de clôture, UTC ISO 8601 ; null si la séance est ouverte. |
| `durationMin` | integer (int32) | non | Durée en minutes (1 à 600) ; null si non renseignée. |
| `entryCount` | integer (int32) | non | Nombre d'entrées non archivées rattachées à la séance. |
| `entryId` | string (uuid) | non | Identifiant de l'entrée séance. |
| `kind` | `intake` \| `session` \| `contact` | non | Nature : intake = accueil, session = séance, contact = hors rendez-vous. |
| `modality` | `in_person` \| `video` \| `phone` \| `email` | non | Modalité : en cabinet, en visio, par téléphone ou par e-mail. |
| `occurredFrom` | string (date-time) | non | Début de la séance (occurred_from), UTC ISO 8601. |
| `summary` | string | non | Compte rendu entier, pour la séance la plus récente seulement ; null pour les autres ou sans compte rendu. |
| `summaryFirstLine` | string | non | Première ligne non vide du compte rendu (200 caractères au plus, « … » si tronquée) ; null sans compte rendu. |
| `title` | string | non | Titre de la séance ; null si elle n'en a pas. |

### <a id="schema-recordcontactrequest"></a>RecordContactRequest

Contact hors rendez-vous (téléphone, e-mail), consigné comme une séance déjà clôturée. authorType et submissionId sont refusés (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `body` | string | oui | Texte du contact, qui devient le compte rendu. Obligatoire. |
| `modality` | `phone` \| `email` | oui | Modalité du contact. Obligatoire. |
| `occurredFrom` | string (date-time) | oui | Date-heure du contact, UTC ISO 8601. Obligatoire. |

### <a id="schema-recordpaymentrequest"></a>RecordPaymentRequest

Paiement reçu (facture émise) ou remboursement versé (avoir avec un remboursement dû). Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer (int64) | oui | Montant en centimes, entier strictement positif, au plus le reste dû de la facture (ou le remboursement encore dû de l'avoir). |
| `mode` | `transfer` \| `cheque` \| `cash` \| `card` \| `other` | oui | Mode : transfer, cheque, cash, card ou other ; pour un paiement, un mode accepté par les réglages, other toujours (MODE_NOT_ACCEPTED sinon). |
| `note` | string | non | Note pour le praticien, 500 caractères au plus ; n'apparaît sur aucun document. |
| `receivedOn` | string (date) | oui | Date de réception (AAAA-MM-JJ), aujourd'hui au plus tard. |
| `reference` | string | non | Référence (numéro de chèque, libellé du virement), 120 caractères au plus. |

### <a id="schema-recoverycodesresponse"></a>RecoveryCodesResponse

Codes de secours de la 2FA, en clair, montrés une seule fois.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `recoveryCodes` | string[] | non | Dix codes de secours à usage unique, au format XXXXX-XXXXX (majuscules et chiffres). Ils remplacent tous les codes précédents, qui ne fonctionnent plus. |

### <a id="schema-recurrencerequest"></a>RecurrenceRequest

Répétition hebdomadaire : toutes les everyWeeks semaines, soit count fois, soit jusqu'à until inclus ; exactement un des deux (sinon 422 sur recurrence : REQUIRED si aucun, INVALID_VALUE si les deux). 26 occurrences au plus (422 TOO_MANY_OCCURRENCES). Chaque occurrence garde l'heure locale du premier rendez-vous dans le fuseau tz, même après un changement d'heure ; aucun décalage sur jour férié.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `count` | integer (int32) | non | Nombre d'occurrences, premier rendez-vous compris : 1 à 26 (au-delà, 422 TOO_MANY_OCCURRENCES). Exclusif de until. |
| `everyWeeks` | integer (int32) | oui | Intervalle en semaines : 1, 2 ou 4 (INVALID_VALUE sinon). Obligatoire. |
| `until` | string (date) | non | Dernier jour possible d'une occurrence, inclus, date ISO 8601 (AAAA-MM-JJ, par exemple 2026-12-28) lue dans le fuseau tz ; pas avant le jour du premier rendez-vous (INVALID_VALUE). Exclusif de count. |

### <a id="schema-registerrequest"></a>RegisterRequest

Inscription ouverte d'un praticien (sans code d'invitation). L'adresse e-mail sert d'identifiant de connexion.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `address` | [Address](#schema-address) | non | Adresse du cabinet ; obligatoire sauf si remoteOnly vaut true (422 ADDRESS_REQUIRED sinon). |
| `consents` | [Consents](#schema-consents) | oui | Consentements CGU et confidentialité, tous deux à true. |
| `email` | string (email) | oui | Adresse e-mail du compte (254 caractères au maximum). |
| `firstName` | string | oui | Prénom (100 caractères au maximum). |
| `lastName` | string | oui | Nom de famille (100 caractères au maximum). |
| `password` | string | oui | Mot de passe (200 caractères au maximum). Politique : 12 caractères au moins, majuscules et minuscules, absent de la liste des mots de passe courants, sans e-mail ni nom (422 PASSWORD_POLICY sinon). |
| `phone` | string | oui | Téléphone, 30 caractères au maximum ; normalisé au format E.164 (PHONE_INVALID si ce n'est pas un numéro plausible ; 06 12 34 56 78 est lu comme +33612345678). |
| `profession` | `psychologist` \| `psychiatrist` \| `coach` | oui | Profession exercée : psychologist (psychologue), psychiatrist (psychiatre) ou coach. Elle fixe les préférences par défaut du compte. |
| `professionalNumber` | string | non | Numéro professionnel facultatif (ADELI, RPPS ou autre), 30 caractères au maximum ; absent ou vide : non renseigné. |
| `remoteOnly` | boolean | non | true si le praticien exerce uniquement à distance (visio) : l'adresse n'est alors pas exigée. Absent = false. |

### <a id="schema-registerresponse"></a>RegisterResponse

Réponse de l'inscription, identique que l'adresse e-mail soit déjà inscrite ou non (anti-énumération) : un e-mail de confirmation ou un e-mail « compte existant » part dans les deux cas.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `status` | `confirmation_email_sent` | non | Toujours confirmation_email_sent. |

### <a id="schema-renameemotionrequest"></a>RenameEmotionRequest

Nouveau libellé d'une émotion personnalisée.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `labelFr` | string | oui | Nouveau libellé français ; obligatoire, non vide, mêmes règles d'unicité qu'à la création. |

### <a id="schema-reviewrequest"></a>ReviewRequest

Qualification d'un justificatif par l'administration.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `reviewedStatus` | `pending` \| `conform` \| `non_conform` | oui | Nouvel état du justificatif : pending (à examiner), conform ou non_conform ; toute autre valeur donne 422 INVALID_REVIEWED_STATUS. |

### <a id="schema-revokedsessionsresponse"></a>RevokedSessionsResponse

Résultat de la révocation des autres sessions.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `revoked` | integer (int32) | non | Nombre de sessions des autres appareils qui ont été révoquées (la session courante est conservée). |

### <a id="schema-searchresult"></a>SearchResult

Page de résultats de la recherche dans l'annuaire public.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `facets` | [Facets](#schema-facets) | non | Facettes du lot filtré, toutes pages confondues. |
| `items` | [Card](#schema-card)[] | non | Fiches de la page, au plus 20, dans l'ordre du tri demandé. |
| `page` | integer (int32) | non | Numéro de la page rendue, à partir de 1. |
| `pageSize` | integer (int32) | non | Taille de page, toujours 20. |
| `total` | integer (int64) | non | Nombre total de fiches correspondantes (dans la limite de 500 fiches examinées). |
| `totalPages` | integer (int32) | non | Nombre total de pages ; 0 s'il n'y a aucun résultat. |

### <a id="schema-sendinvoicerequest"></a>SendInvoiceRequest

Envoi par e-mail : destinataire, objet, message et modèle utilisé. Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `body` | string | oui | Message, 5 000 caractères au plus, envoyé tel quel en texte brut (variables remplacées), sans rien d'autre que le PDF joint. |
| `subject` | string | oui | Objet, 200 caractères au plus, sur une seule ligne. Les variables {numéro}, {montant}, {reste dû} et {échéance} sont remplacées à l'envoi. |
| `template` | `invoice` \| `reminder` | oui | Modèle de départ : invoice (envoi) ou reminder (relance) ; inscrit dans l'historique. |
| `to` | string | oui | Adresse du destinataire, une seule, 320 caractères au plus (EMAIL_INVALID sinon, ou si elle est absente). |

### <a id="schema-sessionresponse"></a>SessionResponse

État courant de la session du praticien connecté.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `displayName` | string | non | Nom affiché (précédé de Dr pour un psychiatre). |
| `email` | string | non | Adresse e-mail du compte. |
| `emailConfirmed` | boolean | non | true si l'adresse e-mail est confirmée (verificationStatus différent de email_pending). |
| `id` | string (uuid) | non | Identifiant du praticien. |
| `profession` | `psychologist` \| `psychiatrist` \| `coach` | non | Profession : psychologist, psychiatrist ou coach. |
| `verificationStatus` | `email_pending` \| `docs_pending` \| `under_review` \| `approved` \| `needs_more` \| `rejected` \| `suspended` \| `closed` | non | Statut de vérification à jour (relu en base à chaque appel) : email_pending = e-mail non confirmé ; docs_pending = justificatifs à déposer ; under_review = dossier en cours d'examen ; approved = praticien vérifié ; needs_more = pièces complémentaires demandées ; rejected = dossier refusé ; suspended = compte suspendu ; closed = compte clos. |

### <a id="schema-signedurldto"></a>SignedUrlDto

URL signée, à courte durée, pour lire un justificatif déchiffré. Elle ne fonctionne qu'avec la session du praticien propriétaire.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `expiresAt` | string (date-time) | non | Date-heure d'expiration de l'URL, en UTC (5 minutes après l'émission). |
| `url` | string | non | Chemin relatif à appeler en GET (avec le cookie de session) : il porte les paramètres exp et sig. Valable 5 minutes. |

### <a id="schema-sincelastsessiondto"></a>SinceLastSessionDto

Entrées postérieures à la dernière séance clôturée.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `entries` | [SinceLastSessionEntryDto](#schema-sincelastsessionentrydto)[] | non | 20 entrées au plus, de la plus récente à la plus ancienne : non archivées, hors séances, non rattachées à la dernière séance, commençant à son début ou après. Sans séance clôturée : les 20 dernières entrées hors séances. |
| `lastSessionAt` | string (date-time) | non | Début de cette séance (occurred_from), UTC ISO 8601 ; null s'il n'y en a pas. |
| `lastSessionId` | string (uuid) | non | Dernière séance clôturée non archivée ; null s'il n'y en a pas. |

### <a id="schema-sincelastsessionentrydto"></a>SinceLastSessionEntryDto

Entrée saisie depuis la dernière séance clôturée.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `entryId` | string (uuid) | non | Identifiant de l'entrée. |
| `occurredFrom` | string (date-time) | non | Début (occurred_from), UTC ISO 8601. |
| `sessionId` | string (uuid) | non | Identifiant de la séance de rattachement. |
| `status` | `draft` \| `final` | non | État de l'entrée : draft = brouillon, final = validée. |
| `title` | string | non | Titre de la version courante ; null si l'entrée n'a pas de titre. |
| `type` | `note` \| `event` \| `situation` \| `feeling` \| `medication` | non | Type d'entrée. |
| `visibility` | `private` \| `clinical` | non | Visibilité : private = réservée au praticien, clinical = dossier clinique. |

### <a id="schema-specialtyfacetcount"></a>SpecialtyFacetCount

Nombre de résultats pour une spécialité de la liste fermée.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | non | Code de la spécialité, à renvoyer dans le filtre specialties. |
| `count` | integer (int64) | non | Nombre de fiches qui auraient ce code seul, tous les autres filtres appliqués sauf specialties. Exact jusqu'à 500 fiches examinées ; au-delà, il porte sur les 500 premières dans l'ordre du tri (G Q48). |
| `labelAr` | string | non | Libellé en arabe ; peut être null pour une entrée ajoutée sans : afficher alors labelFr. |
| `labelEn` | string | non | Libellé en anglais ; peut être null pour une entrée ajoutée sans. |
| `labelFr` | string | non | Libellé en français. |

### <a id="schema-startsessionrequest"></a>StartSessionRequest

Démarrage d'une séance maintenant. authorType et submissionId sont refusés (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `modality` | `in_person` \| `video` \| `phone` \| `email` | oui | Modalité de la séance. Obligatoire. |

### <a id="schema-submitcontactrequest"></a>SubmitContactRequest

Message d'un visiteur à un praticien, relayé par e-mail. Il n'est rattaché à aucun dossier patient.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `consent` | boolean | oui | Consentement du visiteur au traitement de son message ; doit valoir true (422 sinon). |
| `email` | string (email) | oui | E-mail du visiteur, 320 caractères au plus ; le praticien y répond directement. |
| `formShownAt` | string (date-time) | oui | Instant d'affichage du formulaire, ISO 8601 UTC ; un envoi moins de 3 secondes après cet instant, ou dans le futur, est ignoré en silence (202 sans envoi). |
| `message` | string | oui | Texte du message, 4 000 caractères au plus. |
| `name` | string | oui | Nom du visiteur, 200 caractères au plus. |
| `subject` | string | non | Objet du message, 200 caractères au plus. Optionnel. |
| `website` | string | non | Piège anti-spam (honeypot) : champ caché du formulaire, à laisser vide ; rempli, le message est ignoré en silence (202 sans envoi). |

### <a id="schema-suspenddto"></a>SuspendDto

Résultat d'une suspension de compte.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `decisionId` | string (uuid) | non | Identifiant de la décision de suspension enregistrée. |
| `id` | string (uuid) | non | Identifiant du compte suspendu. |
| `suspendedAt` | string (date-time) | non | Date-heure UTC (ISO 8601) de la suspension. |
| `verificationStatus` | string | non | Nouveau statut de vérification, toujours suspended. |

### <a id="schema-tagdto"></a>TagDto

Tag libre du praticien associé à un patient.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | string (uuid) | non | Identifiant du tag. |
| `label` | string | non | Libellé du tag, tel qu'affiché. |

### <a id="schema-tagrequest"></a>TagRequest

Libellé d'un tag à créer ou à substituer au libellé actuel.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `label` | string | oui | Libellé du tag ; obligatoire, non vide. Un « # » est ignoré, les espaces de bord sont retirés ; l'unicité se juge sans casse ni accents. Un libellé égal à une émotion visible du praticien est refusé (TAG_IS_EMOTION). |

### <a id="schema-tagview"></a>TagView

Tag libre du praticien connecté, utilisable sur ses patients et ses entrées.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `createdAt` | string (date-time) | non | Date-heure de création, UTC ISO 8601. |
| `id` | string (uuid) | non | Identifiant du tag. |
| `label` | string | non | Libellé tel que saisi, sans aucun « # », espaces de bord retirés. |
| `normalizedLabel` | string | non | Libellé normalisé servant à l'unicité et aux recherches : minuscules, sans accents ni « # ». |
| `usageCount` | integer (int32) | non | Compteur d'usages maintenu pour l'autocomplétion ; additionné lors d'une fusion de tags. |

### <a id="schema-tagsrequest"></a>TagsRequest

Liste complète des tags d'un patient (remplace la liste existante).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `tags` | string[] | non | Libellés de tags existants du praticien (à créer d'abord par POST /api/tags). Un libellé qui correspond à une émotion est refusé (TAG_IS_EMOTION), un libellé inconnu aussi (TAG_UNKNOWN). Liste vide pour retirer tous les tags ; les doublons sont fusionnés. |

### <a id="schema-timelineemotiondto"></a>TimelineEmotionDto

Émotion d'un ressenti d'après le catalogue de vocabulaire du praticien.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | non | Code de l'émotion. |
| `family` | string | non | Famille de l'émotion d'après le catalogue : joy, trust, fear, surprise, sadness, disgust, anger ou anticipation. Null si elle est inconnue. |

### <a id="schema-timelinefacetsdto"></a>TimelineFacetsDto

Comptes de toute la fenêtre filtrée (et non de la seule page), indépendants du curseur. Triés du plus fréquent au plus rare.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `emotions` | object | non | Nombre de ressentis par émotion (clé = code de l'émotion). |
| `tags` | object | non | Nombre d'entrées par tag (clé = libellé du tag). |
| `types` | object | non | Nombre d'entrées par type (clé = code du type). |

### <a id="schema-timelineitemdto"></a>TimelineItemDto

Entrée allégée de la chronologie : de quoi dessiner une ligne sans charger l'entrée complète (GET /api/entries/{id}).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `authorType` | `practitioner` | non | Provenance de l'entrée. Lecture seule : vaut toujours practitioner en V1. |
| `emotion` | [TimelineEmotionDto](#schema-timelineemotiondto) | non | Émotion du ressenti. Renseignée pour le type feeling, null sinon. |
| `id` | string (uuid) | non | Identifiant de l'entrée. |
| `intensity` | integer (int32) | non | Intensité du ressenti, de 0 à 10. Null pour les autres types. |
| `linkCount` | integer (int32) | non | Nombre de liens acceptés portant sur l'entrée. |
| `occurred` | [EntryOccurredDto](#schema-entryoccurreddto) | non | Moment auquel l'entrée a eu lieu, avec sa précision. |
| `ongoing` | boolean | non | Vrai pour une situation sans fin (occurred.to nul), toujours en cours. Faux pour tout autre élément. |
| `recordedAt` | string (date-time) | non | Instant d'enregistrement de l'entrée, UTC ISO 8601. |
| `sessionId` | string (uuid) | non | Identifiant de la séance de l'entrée. Null pour une séance (une séance n'est rattachée à aucune séance). |
| `status` | `draft` \| `final` | non | Statut : draft = brouillon ; final = définitive. |
| `tags` | string[] | non | Libellés des tags actifs de l'entrée, triés sans tenir compte de la casse. |
| `title` | string | non | Titre de la version courante. Null si la version n'en a pas. |
| `type` | `note` \| `event` \| `situation` \| `feeling` \| `session` \| `medication` | non | Type de l'entrée. |
| `visibility` | `private` \| `clinical` | non | Visibilité : private = visible du seul praticien auteur ; clinical = partagée avec l'équipe clinique. |

### <a id="schema-timelinepagedto"></a>TimelinePageDto

Page de chronologie, triée par début d'occurrence décroissant (puis identifiant décroissant), avec facettes de la fenêtre et situations en cours.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `facets` | [TimelineFacetsDto](#schema-timelinefacetsdto) | non | Facettes de toute la fenêtre filtrée. |
| `items` | [TimelineItemDto](#schema-timelineitemdto)[] | non | Entrées de la page, de la plus récente à la plus ancienne. |
| `nextCursor` | string | non | Curseur opaque à renvoyer tel quel dans le paramètre cursor pour obtenir la page suivante. Null sur la dernière page. |
| `ongoingSituations` | [TimelineItemDto](#schema-timelineitemdto)[] | non | Situations non archivées dont la plage chevauche la fenêtre, y compris celles commencées avant from et toujours en cours. Seuls les filtres de fenêtre, de brouillon et de visibilité s'appliquent (pas types, emotions ni tags) ; indépendantes de la pagination. |

### <a id="schema-timelineperioddto"></a>TimelinePeriodDto

Agrégats d'une période (un mois ou une année, en UTC).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `averageIntensity` | number (double) | non | Intensité moyenne des ressentis de la période. Null s'il n'y en a pas. |
| `counts` | object | non | Nombre d'entrées de la période par type (clé = code du type). |
| `feelingCount` | integer (int32) | non | Nombre de ressentis de la période. |
| `from` | string (date-time) | non | Début de la période, UTC ISO 8601. |
| `period` | string | non | Libellé de la période : AAAA-MM pour un mois, AAAA pour une année. |

### <a id="schema-timelinesummarydto"></a>TimelineSummaryDto

Résumé de la chronologie par mois ou par année. Seules les périodes qui contiennent au moins une entrée sont renvoyées, de la plus ancienne à la plus récente.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `granularity` | `month` \| `year` | non | Granularité demandée. |
| `periods` | [TimelinePeriodDto](#schema-timelineperioddto)[] | non | Périodes non vides, de la plus ancienne à la plus récente. |

### <a id="schema-topemotiondto"></a>TopEmotionDto

Émotion dominante et variation par rapport à la fenêtre précédente.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | non | Code de l'émotion. |
| `count` | integer (int32) | non | Nombre de ressentis dans la fenêtre. |
| `delta` | integer (int32) | non | count moins previousCount (négatif si en baisse). |
| `label` | string | non | Libellé français de l'émotion. |
| `previousCount` | integer (int32) | non | Nombre de ressentis dans la fenêtre précédente, de même longueur. |

### <a id="schema-trenddto"></a>TrendDto

Courbe d'intensité et repères de la fenêtre.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `markers` | [TrendMarkerDto](#schema-trendmarkerdto)[] | non | Séances et débuts/fins de médicament dont le jour tombe dans la fenêtre, par date croissante. |
| `points` | [TrendPointDto](#schema-trendpointdto)[] | non | Points de la courbe, dates croissantes, la dernière étant aujourd'hui : un par jour pour 30d et 90d, un par semaine pour 12m ; 90 au plus. |

### <a id="schema-trendmarkerdto"></a>TrendMarkerDto

Repère sur la courbe : séance ou début/fin de médicament.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `change` | `start` \| `end` | non | Pour un médicament : start (début) ou end (fin) ; null pour une séance. |
| `date` | string (date) | non | Jour UTC du repère, AAAA-MM-JJ. |
| `entryId` | string (uuid) | non | Identifiant de l'entrée séance ou médicament. |
| `kind` | `session` \| `medication` | non | Nature du repère : session ou medication. |
| `label` | string | non | Titre de la séance (null sans titre) ou « molécule dosage » du médicament (« molécule » seule sans dosage). |
| `sessionKind` | `intake` \| `session` \| `contact` | non | Pour une séance : intake (accueil), session (séance) ou contact (hors rendez-vous) ; null pour un médicament. |

### <a id="schema-trendpointdto"></a>TrendPointDto

Point de la courbe : moyenne glissante sur 7 jours à cette date.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `averageIntensity` | number (double) | non | Intensité moyenne (0 à 10, deux décimales) des ressentis des 7 derniers jours jusqu'à cette date ; null si aucun ressenti. |
| `date` | string (date) | non | Jour UTC du point, AAAA-MM-JJ. |
| `valence` | number (double) | non | Valence moyenne (-2 à 2, deux décimales) des valences connues sur les 7 jours ; null si aucune. Toujours null tant que les valences des émotions ne sont pas renseignées. |

### <a id="schema-twofactordisablerequest"></a>TwoFactorDisableRequest

Confirmation de la désactivation de la 2FA.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | oui | Code TOTP à 6 chiffres ou code de secours non utilisé (32 caractères au maximum). |
| `password` | string | oui | Mot de passe actuel du compte (200 caractères au maximum). |

### <a id="schema-twofactorenableresponse"></a>TwoFactorEnableResponse

Secret TOTP en attente d'activation, montré une seule fois.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `otpauthUri` | string | non | URI otpauth:// à encoder en QR code (émetteur PsyMate, SHA1, 6 chiffres, pas de 30 s). |
| `secret` | string | non | Secret TOTP en Base32, à saisir dans l'application d'authentification si le QR code n'est pas lisible. |

### <a id="schema-twofactorverifyrequest"></a>TwoFactorVerifyRequest

Premier code TOTP produit par l'application d'authentification.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `code` | string | oui | Code TOTP à 6 chiffres affiché par l'application (32 caractères max). |

### <a id="schema-updateappointmentrequest"></a>UpdateAppointmentRequest

Modification partielle : un champ absent reste inchangé ; planningNote à null efface la note ; guest remplace l'identité d'un invité. patientId (passer par /attach-patient), tentative, recurrence, status, practitionerId, tenantId, sessionEntryId, authorType et submissionId sont refusés (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `durationMin` | integer (int32) | non | Nouvelle durée en minutes, de 5 à 600 ; le début est conservé. |
| `guest` | [GuestRequest](#schema-guestrequest) | non | Correction de l'identité de l'invité (G Q60) : lastName obligatoire et remplacé ; firstName et phone absents ou null restent inchangés, une chaîne vide les efface. 422 INVALID_VALUE si le rendez-vous vise un patient ou si l'invité est purgé. |
| `modality` | `in_person` \| `video` \| `phone` | non | Nouvelle modalité. |
| `planningNote` | string,null | non | Nouvelle note de planification (2 000 caractères au plus) ; null l'efface. |
| `startsAt` | string (date-time) | non | Nouveau début, UTC ISO 8601 ; la durée est conservée si elle n'est pas fournie. |

### <a id="schema-updatebillablesessionrequest"></a>UpdateBillableSessionRequest

Tarif ou prestation de cette séance seulement. Un champ absent reste inchangé ; null l'efface et rend le tarif calculé. Montant en centimes d'euro entiers : un nombre décimal ou une chaîne est refusé (INVALID_FORMAT). Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `amount` | integer,null (int32) | non | Montant fixé sur la séance, en centimes d'euro, entier strictement positif ; null rend le tarif calculé (tarif du patient, sinon prix de la prestation). |
| `serviceId` | string,null (uuid) | non | Prestation de la séance, non archivée, du praticien ; null revient à la prestation par défaut. |

### <a id="schema-updatebillingservicerequest"></a>UpdateBillingServiceRequest

Modification partielle : un champ absent ou null reste inchangé ; durationMin à null efface la durée ; isDefault à true fait de cette prestation la prestation par défaut et retire le défaut de l'autre. Montant en centimes d'euro entiers : un nombre décimal est refusé (INVALID_FORMAT). Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `durationMin` | integer,null (int32) | non | Nouvelle durée en minutes, de 1 à 600 ; null l'efface. |
| `isDefault` | boolean | non | true : devient la prestation par défaut. false sur la prestation par défaut est refusé (INVALID_VALUE) : il faut désigner une autre prestation par défaut. |
| `label` | string | non | Nouveau libellé, non vide, 120 caractères au plus. |
| `price` | integer (int32) | non | Nouveau prix en centimes d'euro, entier strictement positif. |

### <a id="schema-updateinvoicerequest"></a>UpdateInvoiceRequest

Modification partielle d'un brouillon : un champ absent reste inchangé. lines remplace toutes les lignes (une ligne de séance retirée rend la séance à facturer). Montants en centimes d'euro entiers : un nombre décimal ou une chaîne est refusé (INVALID_FORMAT). Tout autre champ est refusé (UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `dueOn` | string,null (date) | non | Date d'échéance (AAAA-MM-JJ), seulement avec l'échéance date, au plus tôt la date d'émission ; null l'efface. |
| `dueTerm` | `on_receipt` \| `days_15` \| `days_30` \| `date` | non | Échéance : on_receipt, days_15, days_30, ou date (dueOn obligatoire). |
| `footerNote` | string,null | non | Mention de bas de page, 500 caractères au plus ; null ou vide l'efface. |
| `issueDate` | string (date) | non | Date d'émission prévue (AAAA-MM-JJ). |
| `lines` | [InvoiceLineRequest](#schema-invoicelinerequest)[] | non | Toutes les lignes, dans l'ordre (remplacement complet) : 100 lignes libres et 200 lignes de séance au plus. Les lignes sont recréées (leur id change). |
| `patientId` | string (uuid) | non | Nouveau patient, tant que le brouillon n'a aucune ligne de séance (sinon 422 INVALID_VALUE) ; le destinataire repasse à celui du nouveau patient, sauf si recipient est donné. |
| `recipient` | [InvoiceRecipientRequest](#schema-invoicerecipientrequest) | non | Destinataire ; null revient au destinataire par défaut du patient. |

### <a id="schema-updatepatientprofileitemrequest"></a>UpdatePatientProfileItemRequest

Correction partielle : une clé absente reste inchangée ; null efface detail, periodLabel ou periodYear ; title ne peut pas devenir vide. La rubrique peut changer : en quittant history, la période est effacée par le serveur ; une période envoyée avec une rubrique autre que history est refusée (422 INVALID_VALUE). Toute autre clé est refusée (422 UNKNOWN_FIELD).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `category` | `history` \| `family` \| `health` \| `values_goals` | non | Nouvelle rubrique : history, family, health ou values_goals (422 INVALID_VALUE sinon ; null : 422 REQUIRED). |
| `detail` | string | non | Nouveau détail, 2 000 caractères au plus (422 OUT_OF_RANGE) ; null l'efface. |
| `periodLabel` | string | non | history seulement : nouvelle période libre, 60 caractères au plus (422 OUT_OF_RANGE) ; null l'efface. |
| `periodYear` | integer (int32) | non | history seulement : nouvelle année de tri, de 1900 à 2100 (422 OUT_OF_RANGE) ; null l'efface. |
| `title` | string | non | Nouveau texte de l'information : non vide (422 REQUIRED), 200 caractères au plus après retrait des espaces de bord (422 OUT_OF_RANGE). |

### <a id="schema-updateprofilerequest"></a>UpdateProfileRequest

Contenu complet du profil d'annuaire : remplace toutes les colonnes éditables, un champ absent reprend sa valeur par défaut. published, slug, profession et photo ne s'envoient pas.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `address` | string | non | Adresse postale du cabinet, 300 caractères au plus. |
| `audiences` | string[] | non | Codes de publics actifs de GET /api/vocabulary/directory, sans doublon. Défaut : liste vide. |
| `availability` | `accepting` \| `waitlist` \| `closed` \| `unknown` | non | Disponibilité : accepting (accepte de nouveaux patients), waitlist (liste d'attente), closed (complet), unknown (non renseignée). Défaut : unknown. |
| `bio` | string | non | Présentation libre, 1 200 caractères au plus. Défaut : aucune. |
| `city` | string | non | Ville, 100 caractères au plus. Requise pour publier. |
| `contactEmail` | string | non | E-mail de contact public, 254 caractères au plus, de la forme x@y. |
| `contactPhone` | string | non | Téléphone de contact, 30 caractères au plus. |
| `country` | string | non | Code pays ISO 3166-1 alpha-2 (deux lettres, converti en majuscules). Défaut : FR. |
| `displayName` | string | oui | Nom affiché dans l'annuaire, obligatoire, 120 caractères au plus. |
| `fees` | string | non | Tarifs, texte libre de 500 caractères au plus. |
| `languages` | string[] | non | Langues de consultation, codes ISO 639-1 (fr, en…), sans doublon. Défaut : liste vide. |
| `modalities` | string[] | non | Modalités parmi in_person (au cabinet), video, home (à domicile), sans doublon. Défaut : liste vide. |
| `nextSlotAt` | string (date) | non | Date du prochain créneau disponible, AAAA-MM-JJ. Défaut : aucune. |
| `postalCode` | string | non | Code postal, 20 caractères au plus. |
| `responseDelay` | string | non | Délai de réponse annoncé, 60 caractères au plus. |
| `showAddress` | boolean | non | true pour afficher publiquement address. Défaut : false. |
| `showEmail` | boolean | non | true pour afficher publiquement contactEmail. Défaut : false. |
| `showPhone` | boolean | non | true pour afficher publiquement contactPhone. Défaut : false. |
| `showProfessionalNumber` | boolean | non | true pour afficher publiquement le numéro professionnel du compte. Défaut : false. |
| `specialties` | string[] | non | Codes de spécialités actifs de GET /api/vocabulary/directory, sans doublon, 8 au plus. Défaut : liste vide. |
| `titleLabel` | string | non | Intitulé libre affiché sous le nom, 120 caractères au plus. Défaut : aucun. |
| `websiteUrl` | string | non | Site web, adresse http ou https avec nom d'hôte, 300 caractères au plus. |

### <a id="schema-verificationdto"></a>VerificationDto

Dossier professionnel du praticien : état de la vérification, justificatifs actifs, pièces manquantes et recommandées, décisions reçues et informations professionnelles.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `decisions` | [DecisionDto](#schema-decisiondto)[] | non | Décisions de l'administration accompagnées d'un message, de la plus récente à la plus ancienne. |
| `documents` | [DocumentDto](#schema-documentdto)[] | non | Justificatifs actifs du dossier (20 au maximum), retirés exclus. |
| `missing` | string[] | non | Types de justificatifs obligatoires encore absents (diploma, identity) ; le dossier ne peut être soumis que si la liste est vide. |
| `profession` | `psychologist` \| `psychiatrist` \| `coach` | non | Profession du praticien : psychologist, psychiatrist ou coach. |
| `professionalInfo` | [ProfessionalInfoDto](#schema-professionalinfodto) | non | Informations professionnelles enregistrées. |
| `recommended` | string[] | non | Types de justificatifs conseillés encore absents (registration pour un psychologue ou un psychiatre, certification pour un coach) ; jamais bloquant. |
| `status` | `email_pending` \| `docs_pending` \| `under_review` \| `approved` \| `needs_more` \| `rejected` \| `suspended` \| `closed` | non | État du dossier : email_pending = e-mail non confirmé ; docs_pending = justificatifs à déposer ; under_review = dossier soumis, en cours d'examen ; approved = praticien vérifié ; needs_more = pièces complémentaires demandées ; rejected = dossier refusé ; suspended = compte suspendu ; closed = compte clos. Le dossier n'est modifiable qu'en docs_pending et needs_more. |
| `submittedAt` | string (date-time) | non | Date-heure de la dernière soumission du dossier, en UTC ; null s'il n'a jamais été soumis. |

### <a id="schema-versiondto"></a>VersionDto

Instantané de la fiche après une modification par PATCH. La création (version 1) n'a pas d'instantané : la liste commence à la version 2.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `authorId` | string (uuid) | non | Identifiant du praticien auteur de la modification. |
| `createdAt` | string (date-time) | non | Date-heure de la modification, UTC ISO 8601. |
| `reason` | string | non | Motif de la modification fourni par le champ reason du PATCH ; null si absent. |
| `snapshot` | object | non | État de la fiche après la modification : objet JSON avec displayName, firstName, lastName, birthDate (AAAA-MM-JJ ou null), pronoun, phone, email, context et followUp. |
| `version` | integer (int32) | non | Numéro de la version produite par la modification. |

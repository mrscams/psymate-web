// Modèles de vue de features/patient-shell (handbook §2, couche 4 → 3) : ce que l'en-tête patient
// et l'onglet Séance (UX-S3) affichent, préparé depuis les DTO par data/patient-shell.api.ts.

import { EntryType } from '../../../shared/ui';

/**
 * Les onglets du dossier dont l'état est mémorisé (B2) ; search remplace le contenu de l'onglet ;
 * session est l'onglet « Séance » (UX-S3), affiché à la place de la vue d'ensemble tant qu'une
 * séance est ouverte ; profile est l'onglet 4 « Profil 360 » (fiche 30, G Q52).
 */
export type ShellTab = 'overview' | 'session' | 'timeline' | 'graph' | 'profile' | 'search';

export const SHELL_TABS: readonly ShellTab[] = [
  'overview',
  'session',
  'timeline',
  'graph',
  'profile',
  'search',
];

export type FlagKind = 'watch' | 'risk' | 'shared_care';

export type SessionModality = 'in_person' | 'video' | 'phone' | 'email';

export type ContactModality = 'phone' | 'email';

/** Le patient tel que l'en-tête le montre (GET /api/patients/{id}). */
export interface ShellPatient {
  id: string;
  displayName: string;
  /** AAAA-MM-JJ ou null. */
  birthDate: string | null;
  /** Début du suivi : followUp.since (fiche 16), sinon la création du dossier. */
  followedSince: string | null;
  flags: FlagKind[];
  /** Modalité habituelle (followUp.modality, fiche 16) : celle des séances démarrées ici. */
  sessionModality: SessionModality;
  /** Durée habituelle d'une séance (followUp.durationMin, fiche 16) ; null si non renseignée. */
  plannedDurationMin: number | null;
  /**
   * Patient archivé (archivedAt renseigné par GET /api/patients/{id}) : le dossier se lit, rien ne
   * s'y écrit (Profil 360 en lecture seule, fiche 30, G Q55). Absent : patient actif.
   */
  archived?: boolean;
}

/**
 * Une séance (entrée de type session) : `open` tant qu'elle n'est pas clôturée. La séance d'accueil
 * (intake, créée avec le patient) n'est ni « en cours » ni « dernière séance » : `kind` la distingue.
 */
export interface ShellSession {
  id: string;
  kind: 'intake' | 'session' | 'contact';
  /** Début (occurred.from), UTC ISO 8601. */
  startedAt: string;
  /** Modalité (cabinet, visio, téléphone, e-mail) ; null si le contrat ne la donne pas. */
  modality: SessionModality | null;
  closedAt: string | null;
  durationMin: number | null;
  summary: string | null;
}

/** Ce que la clôture envoie (POST /api/sessions/{id}/close). */
export interface CloseSessionInput {
  /** 1 à 600 ; absente : la durée par défaut des préférences. */
  durationMin?: number;
  summary?: string;
}

/** Contact hors rendez-vous (POST /api/patients/{id}/sessions/contact), consigné déjà clôturé. */
export interface ContactInput {
  modality: ContactModality;
  occurredFrom: string;
  body: string;
}

/** Une séance ordinaire non clôturée : celle que l'en-tête montre « en cours ». */
export function isOpen(session: ShellSession | null): boolean {
  return !!session && session.kind !== 'intake' && session.closedAt === null;
}

/** Une séance ordinaire ou un contact clôturé : « Dernière séance ». */
export function isClosed(session: ShellSession | null): boolean {
  return !!session && session.kind !== 'intake' && session.closedAt !== null;
}

// ---------------------------------------------------------------- onglet Séance (UX-S3)

/**
 * Une entrée notée pendant la séance ouverte (« Noté pendant cette séance », proposition 04b) :
 * une ligne de la chronologie (TimelineItemDto) rattachée à la séance courante. La chronologie ne
 * porte pas d'extrait du texte (index des propositions, « What would need the backend ») : la ligne
 * se nomme par le titre de repli partagé entryTitle().
 */
export interface NotedEntry {
  id: string;
  type: EntryType;
  title: string | null;
  status: 'draft' | 'final';
  /** Instant d'enregistrement (l'heure de la ligne), UTC ISO 8601 ; null si inconnu. */
  recordedAt: string | null;
  occurredFrom: string | null;
  emotionCode: string | null;
  intensity: number | null;
  /** Nombre de liens acceptés : la phrase de lien n'est lue que s'il y en a. */
  linkCount: number;
  /** Situation sans fin, toujours en cours. */
  ongoing: boolean;
}

/** La séance précédente (GET /api/entries/{id} de la séance qui précède la séance ouverte). */
export interface PreviousSession {
  id: string;
  kind: 'intake' | 'session' | 'contact';
  startedAt: string | null;
  durationMin: number | null;
  modality: SessionModality | null;
  /** Compte rendu entier ; null s'il n'y en a pas. */
  summary: string | null;
}

/** « À garder en tête » : drapeaux, médicaments en cours, situations en cours (vue d'ensemble). */
export interface SessionReminders {
  flags: { kind: FlagKind; reason: string | null }[];
  medications: { entryId: string; molecule: string; dosage: string | null; since: string | null }[];
  situations: { entryId: string; title: string | null; since: string | null }[];
  /** « Depuis la séance du … » : entrées entre les séances (sinceLastSession de la vue d'ensemble). */
  since: {
    lastSessionAt: string | null;
    entries: {
      entryId: string;
      type: EntryType;
      title: string | null;
      occurredFrom: string | null;
    }[];
  };
}

/** Le contexte de l'onglet Séance, lu une fois par séance ouverte : séance précédente et rappels. */
export interface SessionContext {
  previous: PreviousSession | null;
  reminders: SessionReminders;
  /** Code d'émotion → libellé dans la langue de l'interface (titre de repli des ressentis). */
  emotionLabels: Record<string, string>;
}

/** Brouillon du panneau de clôture, gardé quand Échap ou le voile le ferment (fiche 00 §6). */
export interface CloseDraft {
  sessionId: string;
  durationMin: string;
  summary: string;
  nextTime: string[];
}

// ---------------------------------------------------------------- facturation à la clôture (M15-22)

/** Modes de paiement du contrat (InvoiceAlreadyPaidRequest.mode). */
export type PaymentModeCode = 'transfer' | 'cheque' | 'cash' | 'card' | 'other';

/** Ordre des puces de mode (maquette facturation/06, comme le panneau de paiement de la fiche 36). */
export const CLOSE_PAYMENT_MODES: readonly PaymentModeCode[] = [
  'cash',
  'cheque',
  'transfer',
  'card',
  'other',
];

/**
 * Ce que le panneau de clôture montre de la facturation (fiche 38, Points d'entrée 2), lu à
 * l'ouverture : le tarif commun du patient (GET /api/patients/{id}/billing, centimes ; null si
 * rateSource vaut none), le libellé de la prestation par défaut (GET /api/me/billing-services) et
 * les modes proposés pour « Réglée en séance » (modes acceptés des réglages, plus « Autre »).
 */
export interface CloseBillingContext {
  rate: number | null;
  serviceLabel: string | null;
  modes: PaymentModeCode[];
  /**
   * Réglages de facturation incomplets (`missing` de GET /api/me/billing-settings non vide :
   * SIRET, adresse, prestation) : l'émission répondrait 422 BILLING_SETTINGS_INCOMPLETE, donc
   * « Réglée en séance » est désactivée.
   */
  settingsIncomplete: boolean;
}

/**
 * Choix du panneau, joué après une clôture réussie : `billable` faux → la séance est écartée
 * (dismiss) ; `paidMode` → facture créée puis émise acquittée. Cases par défaut (cochée, non
 * réglée) : aucun appel de plus.
 */
export interface CloseBilling {
  billable: boolean;
  paidMode: PaymentModeCode | null;
}

/** Modes proposés : ceux que les réglages acceptent, plus « Autre » (toujours accepté), dans l'ordre de la maquette. */
export function closeOfferedModes(accepted: readonly string[]): PaymentModeCode[] {
  return CLOSE_PAYMENT_MODES.filter((mode) => mode === 'other' || accepted.includes(mode));
}

/**
 * Mode choisi d'emblée : Espèces s'il est accepté (maquette facturation/06 : le patient paie en
 * sortant), sinon le premier mode accepté dans l'ordre affiché, sinon « Autre ».
 */
export function closeDefaultMode(offered: readonly PaymentModeCode[]): PaymentModeCode {
  if (offered.includes('cash')) return 'cash';
  return offered.find((mode) => mode !== 'other') ?? 'other';
}

/** Seule une séance ordinaire se facture (G Q86) : ni l'accueil ni un contact. */
export function isBillableSession(session: ShellSession | null): boolean {
  return session?.kind === 'session';
}

/**
 * Jour civil à Paris (AAAA-MM-JJ) : date de réception du paiement de « Réglée en séance ». Le
 * contrat refuse une date future au jour de Europe/Paris ; un navigateur en avance sur Paris
 * (après minuit ailleurs) aurait sinon un 422. Format technique, pas d'affichage : aucune locale
 * d'interface ici.
 */
export function parisToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/**
 * Fenêtre de grâce (G Q31, versioning.grace-period = 75 min) : une entrée notée il y a moins de
 * 75 minutes se corrige en place (« modifier ») ; au-delà, sa correction crée une version
 * (« corriger »). Le serveur reste juge ; le libellé seul change ici.
 */
export const EDIT_GRACE_MS = 75 * 60_000;

export function inGrace(recordedAt: string | null, now: Date): boolean {
  if (!recordedAt) return false;
  const recorded = Date.parse(recordedAt);
  return !Number.isNaN(recorded) && now.getTime() - recorded < EDIT_GRACE_MS;
}

/** Minutes écoulées depuis le début de la séance, jamais négatives. */
export function elapsedMinutes(startedAt: string, now: Date): number {
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return 0;
  return Math.max(0, Math.floor((now.getTime() - start) / 60_000));
}

/** Minutes au-delà de la durée prévue (0 tant qu'elle n'est pas atteinte). */
export function overtimeMinutes(elapsed: number, plannedMin: number): number {
  return Math.max(0, elapsed - plannedMin);
}

/** Bornes du contrat (CloseSessionRequest.durationMin). */
export const CLOSE_DURATION_MIN = 1;
export const CLOSE_DURATION_MAX = 600;

/**
 * Durée proposée à la clôture (proposition 04b, état 5) : le temps écoulé arrondi à 5 minutes, au
 * moins 1 ; passé le seuil « non clôturée » (3 h), la durée prévue (la séance n'a visiblement pas
 * duré trois heures), bornée par le contrat.
 */
export function proposedDuration(
  elapsed: number,
  plannedMin: number,
  unclosedAfterMin: number,
): number {
  const base = elapsed > unclosedAfterMin ? plannedMin : Math.round(elapsed / 5) * 5;
  return Math.min(CLOSE_DURATION_MAX, Math.max(CLOSE_DURATION_MIN, base));
}

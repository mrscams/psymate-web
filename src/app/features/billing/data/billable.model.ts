/**
 * Séances à facturer (fiche 34, contrat 0.17.0) : GET /api/billing/billable-sessions et
 * …/dismissed, tels quels. Montants en centimes entiers servis par l'API (G Q69) : l'écran les
 * affiche, il ne les additionne jamais (ni total de groupe, ni total de sélection). Aucun texte
 * clinique : date, modalité, durée, prestation et montant seulement.
 */

/** Origine du tarif (G Q87) : montant fixé sur la séance, tarif du patient, prestation, aucun. */
export type BillableRateSource = 'session' | 'patient' | 'service' | 'none';

export interface BillablePatient {
  id: string;
  displayName: string;
  archived: boolean;
}

export interface BillableSession {
  sessionEntryId: string;
  /** Jour de la séance (AAAA-MM-JJ, Paris). */
  occurredOn: string;
  /** in_person, video, phone, email ; null si inconnue. */
  modality: string | null;
  durationMin: number | null;
  serviceId: string | null;
  serviceLabel: string | null;
  /** Tarif retenu, en centimes ; null quand `rateSource` vaut `none`. */
  amount: number | null;
  rateSource: BillableRateSource;
}

export interface BillableGroup {
  patient: BillablePatient;
  /** Tarif commun (patient, sinon prestation par défaut), en centimes ; null s'il n'y en a aucun. */
  rate: number | null;
  /** `session` dès qu'une séance du groupe a un montant fixé. */
  rateSource: BillableRateSource;
  openDraftCount: number;
  lastInvoice: { number: string; issueDate: string } | null;
  /** Par date croissante (ordre de l'API). */
  sessions: BillableSession[];
}

export interface BillableList {
  /** Par nom affiché (ordre de l'API). */
  groups: BillableGroup[];
  /** Séances écartées des 90 derniers jours. */
  dismissedCount: number;
}

/** Une séance écartée (…/dismissed) : même forme, avec son patient. */
export interface DismissedSession extends BillableSession {
  patient: BillablePatient;
}

/** Un brouillon créé par lot (POST /api/invoices/batch) ; `total` en centimes, servi. */
export interface CreatedDraft {
  id: string;
  patient: BillablePatient;
  total: number;
}

/** PATCH d'une séance : absent = inchangé ; null rend le tarif calculé. */
export interface BillableSessionPatch {
  amount?: number | null;
  serviceId?: string | null;
}

/** Séances par lot, au plus (POST /api/invoices/batch : `sessionEntryIds` de 1 à 200). */
export const BATCH_LIMIT = 200;

/** Vue de la page (`?vue=`) : par patient (défaut) ou par date. */
export type BillableView = 'patient' | 'date';

export function parseView(value: string | null): BillableView {
  return value === 'date' ? 'date' : 'patient';
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Jour civil local (AAAA-MM-JJ) : « aujourd'hui » de `?jusqu=` absent. */
export function localDay(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** `?jusqu=` lisible (AAAA-MM-JJ, date réelle), sinon null (aujourd'hui). */
export function parseUntil(value: string | null): string | null {
  if (!value || !ISO_DAY.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

/** Une séance se coche : patient non archivé et tarif connu (sinon `422 RATE_REQUIRED`). */
export function isSelectable(group: BillableGroup, session: BillableSession): boolean {
  return !group.patient.archived && session.amount !== null;
}

/** Le groupe a au moins une séance sans tarif : avertissement et « Renseigner le tarif ». */
export function lacksRate(group: BillableGroup): boolean {
  return group.sessions.some((session) => session.amount === null);
}

export function selectableIds(group: BillableGroup): string[] {
  return group.sessions
    .filter((session) => isSelectable(group, session))
    .map((session) => session.sessionEntryId);
}

export function allSelectableIds(groups: readonly BillableGroup[]): string[] {
  return groups.flatMap(selectableIds);
}

/** État d'une case qui en coiffe d'autres : vide, mixte, cochée. */
export type CheckState = 'none' | 'some' | 'all';

export function checkState(ids: readonly string[], selected: ReadonlySet<string>): CheckState {
  const count = ids.filter((id) => selected.has(id)).length;
  if (count === 0) return 'none';
  return count === ids.length ? 'all' : 'some';
}

/** Ce qui sera créé : un brouillon par patient, dans l'ordre des groupes ; des comptes, aucun montant. */
export interface SelectionSummary {
  sessionCount: number;
  patients: { patient: BillablePatient; sessionCount: number }[];
  /** Séances choisies, dans l'ordre de la liste (corps de POST /api/invoices/batch). */
  ids: string[];
}

export function selectionSummary(
  groups: readonly BillableGroup[],
  selected: ReadonlySet<string>,
): SelectionSummary {
  const patients: SelectionSummary['patients'] = [];
  const ids: string[] = [];
  for (const group of groups) {
    const chosen = selectableIds(group).filter((id) => selected.has(id));
    if (chosen.length === 0) continue;
    patients.push({ patient: group.patient, sessionCount: chosen.length });
    ids.push(...chosen);
  }
  return { sessionCount: ids.length, patients, ids };
}

/** Après une relecture : la sélection ne garde que les séances encore présentes et cochables. */
export function pruneSelection(
  groups: readonly BillableGroup[],
  selected: ReadonlySet<string>,
): Set<string> {
  const still = new Set(allSelectableIds(groups));
  return new Set([...selected].filter((id) => still.has(id)));
}

/** Une ligne de la vue par date : la séance et son groupe. */
export interface DatedSession {
  group: BillableGroup;
  session: BillableSession;
}

/**
 * Vue *Par date* (fiche 34, Structure 5) : le contrat n'a pas de paramètre de vue et rend les
 * séances par patient ; elles sont réordonnées ici par `occurredOn` (seule exception à « l'ordre de
 * l'API »). Tri stable : deux séances du même jour gardent l'ordre de l'API.
 */
export function byDate(groups: readonly BillableGroup[]): DatedSession[] {
  return groups
    .flatMap((group) => group.sessions.map((session) => ({ group, session })))
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        compareDays(a.row.session.occurredOn, b.row.session.occurredOn) || a.index - b.index,
    )
    .map(({ row }) => row);
}

/** Jours AAAA-MM-JJ comparés comme des chaînes (ordre technique, sans locale). */
function compareDays(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Le groupe qui porte une séance (message de `422 RATE_REQUIRED` sur son groupe). */
export function groupOf(
  groups: readonly BillableGroup[],
  sessionEntryId: string,
): BillableGroup | null {
  return (
    groups.find((group) =>
      group.sessions.some((session) => session.sessionEntryId === sessionEntryId),
    ) ?? null
  );
}

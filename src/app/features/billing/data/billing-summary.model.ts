/**
 * Chiffres de la facturation (contrat 0.17.0) : le bandeau du cabinet (GET /api/billing/summary,
 * fiche 33) et la carte d'un patient (GET /api/patients/{id}/billing, fiche 38). Montants en
 * centimes entiers, servis par l'API : l'écran les affiche, il ne les additionne jamais (G Q69).
 */

/** GET /api/billing/summary. */
export interface BillingSummary {
  /** Mois de `collected`, AAAA-MM (jour de Paris). */
  month: string;
  collected: number;
  paymentCount: number;
  outstanding: number;
  outstandingCount: number;
  overdue: number;
  overdueCount: number;
  /** Null sans facture en retard. */
  oldestOverdueDays: number | null;
  billableCount: number;
  billableAmount: number;
  billableWithoutRate: number;
}

/** Origine du tarif commun d'un patient (`session` n'apparaît jamais ici, contrat). */
export type RateSource = 'patient' | 'service' | 'none';

/** GET /api/patients/{id}/billing. */
export interface PatientBilling {
  patient: { id: string; displayName: string; archived: boolean };
  balanceDue: number;
  dueInvoiceCount: number;
  /** AAAA-MM-JJ ; null sans reste dû. */
  nextDueOn: string | null;
  billableCount: number;
  /** Centimes ; null quand `rateSource` vaut `none`. */
  rate: number | null;
  rateSource: RateSource;
  /** Destinataire par défaut d'une nouvelle facture. */
  recipient: { name: string; addressLines: string | null };
}

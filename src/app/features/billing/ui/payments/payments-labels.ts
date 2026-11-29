import { formatLocale } from '../../../../core/i18n';
import { PaymentModeCode } from '../../data/invoice-draft.model';
import { Period, PeriodScope } from '../../data/payments.model';

/**
 * Libellés du journal des encaissements (fiche 37, maquette facturation/05) employés à plusieurs
 * endroits (barre d'outils, résumé, tableau, page). Ceux que la fiche ne donne pas reprennent la
 * maquette (« libellé proposé ») ; les autres sont signalés « proposé » dans leur description. Les
 * noms des modes (Virement, Chèque…) sont ceux du module (PAID_MODE_LABELS).
 */

export const SCOPE_LABELS: Record<PeriodScope, string> = {
  month: $localize`:Étendue de la période du journal des paiements (fiche 37)@@billing.payments.scope.month:Mois`,
  quarter: $localize`:Étendue de la période du journal des paiements (fiche 37)@@billing.payments.scope.quarter:Trimestre`,
  year: $localize`:Étendue de la période du journal des paiements (fiche 37)@@billing.payments.scope.year:Année`,
};

export const ALL_MODES_LABEL = $localize`:Filtre de mode du journal des paiements, tous les modes (fiche 37)@@billing.payments.mode.all:Tous`;

/** Noms des flèches de la période (fiche 37 pour le mois, maquette 05 pour le trimestre et l'année). */
export const PERIOD_ARROWS: Record<PeriodScope, { previous: string; next: string }> = {
  month: {
    previous: $localize`:Flèche de la période du journal des paiements (fiche 37)@@billing.payments.previous.month:Mois précédent`,
    next: $localize`:Flèche de la période du journal des paiements (fiche 37)@@billing.payments.next.month:Mois suivant`,
  },
  quarter: {
    previous: $localize`:Flèche de la période du journal des paiements (maquette 05)@@billing.payments.previous.quarter:Trimestre précédent`,
    next: $localize`:Flèche de la période du journal des paiements (maquette 05)@@billing.payments.next.quarter:Trimestre suivant`,
  },
  year: {
    previous: $localize`:Flèche de la période du journal des paiements (maquette 05)@@billing.payments.previous.year:Année précédente`,
    next: $localize`:Flèche de la période du journal des paiements (maquette 05)@@billing.payments.next.year:Année suivante`,
  },
};

function formatYear(year: number, locale: string): string {
  return new Intl.DateTimeFormat(formatLocale(locale), { year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, 0, 1)),
  );
}

function quarterLabel(index: number, year: string): string {
  switch (index) {
    case 1:
      return $localize`:Libellé du premier trimestre (journal des paiements)@@billing.payments.quarter.1:1ᵉʳ trimestre ${year}:year:`;
    case 2:
      return $localize`:Libellé du deuxième trimestre (journal des paiements)@@billing.payments.quarter.2:2ᵉ trimestre ${year}:year:`;
    case 3:
      return $localize`:Libellé du troisième trimestre (journal des paiements)@@billing.payments.quarter.3:3ᵉ trimestre ${year}:year:`;
    default:
      return $localize`:Libellé du quatrième trimestre (maquette 05, 4ᵉ trimestre 2026)@@billing.payments.quarter.4:4ᵉ trimestre ${year}:year:`;
  }
}

/**
 * Libellé de la période, par la locale de formatage de core/i18n : « novembre 2026 », « 4ᵉ trimestre
 * 2026 », « 2026 ». Dans une phrase (« Encaissé en novembre 2026 ») tel quel ; dans la barre,
 * `capitalized` met la majuscule (« Novembre 2026 »).
 */
export function periodLabel(period: Period, locale: string, capitalized = false): string {
  let label: string;
  switch (period.scope) {
    case 'month':
      label = new Intl.DateTimeFormat(formatLocale(locale), {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(period.year, period.index - 1, 1)));
      break;
    case 'quarter':
      label = quarterLabel(period.index, formatYear(period.year, locale));
      break;
    case 'year':
      label = formatYear(period.year, locale);
      break;
  }
  return capitalized
    ? label.charAt(0).toLocaleUpperCase(formatLocale(locale)) + label.slice(1)
    : label;
}

/** « Encaissé en novembre 2026 » (fiche 37, Structure 2). */
export function collectedIn(period: string): string {
  return $localize`:Titre du résumé du journal des paiements (fiche 37)@@billing.payments.collectedIn:Encaissé en ${period}:period:`;
}

/** Vide sous filtre de mode (fiche 37 : « Aucun paiement par chèque sur cette période »). */
export function emptyForMode(mode: PaymentModeCode): string {
  switch (mode) {
    case 'transfer':
      return $localize`:Vide du journal sous filtre de mode, virement (proposé)@@billing.payments.empty.transfer:Aucun paiement par virement sur cette période`;
    case 'cheque':
      return $localize`:Vide du journal sous filtre de mode, chèque (fiche 37)@@billing.payments.empty.cheque:Aucun paiement par chèque sur cette période`;
    case 'cash':
      return $localize`:Vide du journal sous filtre de mode, espèces (proposé)@@billing.payments.empty.cash:Aucun paiement en espèces sur cette période`;
    case 'card':
      return $localize`:Vide du journal sous filtre de mode, carte (proposé)@@billing.payments.empty.card:Aucun paiement par carte sur cette période`;
    case 'other':
      return $localize`:Vide du journal sous filtre de mode, autre mode (proposé)@@billing.payments.empty.other:Aucun paiement d'un autre mode sur cette période`;
  }
}

export const PAYMENTS_MESSAGES = {
  errorTitle: $localize`:Erreur du journal des paiements (proposé)@@billing.payments.error.title:Les paiements n'ont pas pu être chargés`,
  empty: $localize`:Vide du journal des paiements (fiche 37)@@billing.payments.empty.period:Aucun paiement sur cette période`,
  allModes: $localize`:Action du vide sous filtre de mode (fiche 37)@@billing.payments.empty.allModes:Tous les modes`,
  exportJournal: $localize`:Bouton d'export du journal des paiements (fiche 37)@@billing.payments.export:Exporter le journal`,
  exportFailed: $localize`:Toast, export du journal impossible (fiche 37)@@billing.payments.exportFailed:Le journal n'a pas pu être exporté.`,
  receiptFailed: $localize`:Avertissement, reçu d'un paiement non téléchargé (journal)@@billing.payments.receiptFailed:Le reçu n'a pas pu être téléchargé. Réessayez.`,
  notCancellable: $localize`:Avertissement du journal, paiement non annulable (409 PAYMENT_NOT_CANCELLABLE, proposé)@@billing.payments.notCancellable:Ce paiement ne peut plus être annulé : un avoir a été émis sur cette facture.`,
  notFound: $localize`:Avertissement du journal, paiement introuvable (404 PAYMENT_NOT_FOUND, proposé)@@billing.payments.notFound:Ce paiement n'existe plus. Le journal a été relu.`,
  cancelFailed: $localize`:Avertissement du journal, annulation refusée (proposé)@@billing.payments.cancelFailed:Le paiement n'a pas pu être annulé. Réessayez.`,
  warning: $localize`:Mot du niveau avertissement (journal des paiements)@@billing.payments.warning:Avertissement`,
};

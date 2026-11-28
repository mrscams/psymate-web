import { DisplayStatus, StatusFilter } from '../../data/invoices.model';

/**
 * Libellés de la liste des factures (fiche 33, maquette facturation/01 ; fiche 38, maquette 06)
 * employés à plusieurs endroits (tableau et cartes, filtres et pied). Une seule unité de traduction
 * par libellé.
 */

/** Le mot de chaque statut affiché (fiche 33, table « Statuts »). */
export const STATUS_LABELS: Record<DisplayStatus, string> = {
  draft: $localize`:Statut d'une facture, brouillon@@billing.status.draft:Brouillon`,
  due: $localize`:Statut d'une facture, émise, à régler@@billing.status.due:À régler`,
  partial: $localize`:Statut d'une facture, payée en partie@@billing.status.partial:Payée en partie`,
  paid: $localize`:Statut d'une facture, payée@@billing.status.paid:Payée`,
  late: $localize`:Statut d'une facture, en retard (décidé par le serveur)@@billing.status.late:En retard`,
  void: $localize`:Statut d'une facture, annulée par un avoir@@billing.status.void:Annulée`,
  credit: $localize`:Statut du document, un avoir@@billing.status.credit:Avoir`,
};

/** Boutons du groupe segmenté, dans l'ordre de la maquette (« Toutes » : aucun filtre). */
export const FILTER_LABELS: Record<StatusFilter | 'all', string> = {
  all: $localize`:Filtre de statut de la liste des factures, toutes@@billing.filter.all:Toutes`,
  draft: $localize`:Filtre de statut, brouillons@@billing.filter.draft:Brouillons`,
  due: $localize`:Filtre de statut, à régler@@billing.filter.due:À régler`,
  late: $localize`:Filtre de statut, en retard@@billing.filter.late:En retard`,
  paid: $localize`:Filtre de statut, payées@@billing.filter.paid:Payées`,
  credit: $localize`:Filtre de statut, avoirs@@billing.filter.credit:Avoirs`,
};

/** Mode du dernier paiement, à côté de « Payée » (minuscule, maquette : « virement »). */
export function paymentModeLabel(mode: string): string {
  switch (mode) {
    case 'transfer':
      return $localize`:Mode du dernier paiement, à côté du statut Payée@@billing.invoices.mode.transfer:virement`;
    case 'cheque':
      return $localize`:Mode du dernier paiement, à côté du statut Payée@@billing.invoices.mode.cheque:chèque`;
    case 'cash':
      return $localize`:Mode du dernier paiement, à côté du statut Payée@@billing.invoices.mode.cash:espèces`;
    case 'card':
      return $localize`:Mode du dernier paiement, à côté du statut Payée@@billing.invoices.mode.card:carte`;
    default:
      return $localize`:Mode du dernier paiement, à côté du statut Payée@@billing.invoices.mode.other:autre`;
  }
}

/** Libellé de la liste des factures d'un état d'erreur, repris par le bandeau (maquette 01). */
export const RETRY_MESSAGE = $localize`:Phrase des erreurs de la liste des factures, du bandeau et de la carte@@billing.invoices.error.message:Vérifiez votre connexion, puis réessayez.`;
export const RETRY_LABEL = $localize`:Bouton de l'état erreur@@state.error.retry:Réessayer`;

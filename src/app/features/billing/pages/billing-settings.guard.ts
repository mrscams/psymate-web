import { CanDeactivateFn } from '@angular/router';

import type { BillingSettingsPage } from './billing-settings.page';

/**
 * Quitter les réglages de facturation (un autre onglet, le rail, le retour du navigateur) avec des
 * modifications non enregistrées ouvre « Quitter sans enregistrer ? » (fiche 39, Interactions ;
 * dialogue de confirmation partagé). « Annuler » garde la page et ses saisies.
 */
export const billingSettingsLeaveGuard: CanDeactivateFn<BillingSettingsPage> = (page) =>
  page.canLeave();

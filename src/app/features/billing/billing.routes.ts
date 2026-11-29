import { Routes } from '@angular/router';

import { BillablePage } from './pages/billable.page';
import { BillingPage } from './pages/billing.page';
import { billingSettingsLeaveGuard } from './pages/billing-settings.guard';
import { BillingSettingsPage } from './pages/billing-settings.page';
import { InvoicesPage } from './pages/invoices.page';
import { InvoiceEditorPage, invoiceEditorMatcher } from './pages/invoice-editor.page';
import { InvoicePage } from './pages/invoice.page';
import { PaymentsPage } from './pages/payments.page';
import type { BillingTab } from './ui/billing-header.component';

/**
 * Montées sous /facturation par app.routes.ts (authGuard, statusGuard). Cadre du module (fiche 33) :
 * pleine largeur (`contentWidth: 'full'`, la page pose ses marges) ; l'en-tête de module (BillingPage)
 * coiffe les quatre onglets ; l'éditeur (/facturation/nouvelle et /facturation/brouillons/:id,
 * fiche 35) a sa propre barre, sur une seule route pour que la page reste la même quand l'URL
 * devient celle du brouillon créé. /facturation/:numero (fiche 36, M15-18 : facture émise ou avoir,
 * avec sa propre barre) vient après les routes fixes (a-facturer, paiements, reglages, nouvelle,
 * brouillons/:id) : un seul segment qui n'est pas une route fixe est un numéro ; un numéro inconnu
 * montre l'état « Cette facture n'existe pas ». Le repli reste pour les adresses de plusieurs
 * segments inconnues du module (elles reviennent à la liste).
 */
export const BILLING_ROUTES: Routes = [
  {
    path: '',
    data: { contentWidth: 'full' },
    children: [
      {
        matcher: invoiceEditorMatcher,
        component: InvoiceEditorPage,
        title: $localize`:Titre d'onglet de l'éditeur d'une nouvelle facture@@billing.pageTitle.new:Nouvelle facture · PsyMate`,
      },
      {
        path: '',
        component: BillingPage,
        children: [
          {
            path: '',
            pathMatch: 'full',
            component: InvoicesPage,
            data: { billingTab: 'invoices' satisfies BillingTab },
            title: $localize`:Titre d'onglet du module Facturation (liste des factures)@@billing.pageTitle.invoices:Facturation · PsyMate`,
          },
          {
            path: 'a-facturer',
            component: BillablePage,
            data: { billingTab: 'billable' satisfies BillingTab },
            title: $localize`:Titre d'onglet de « À facturer » (module Facturation)@@billing.pageTitle.billable:À facturer · Facturation · PsyMate`,
          },
          {
            path: 'paiements',
            component: PaymentsPage,
            data: { billingTab: 'payments' satisfies BillingTab },
            title: $localize`:Titre d'onglet des paiements (module Facturation)@@billing.pageTitle.payments:Paiements · Facturation · PsyMate`,
          },
          {
            path: 'reglages',
            component: BillingSettingsPage,
            canDeactivate: [billingSettingsLeaveGuard],
            data: { billingTab: 'settings' satisfies BillingTab },
            title: $localize`:Titre d'onglet des réglages de facturation@@billing.pageTitle.settings:Réglages · Facturation · PsyMate`,
          },
        ],
      },
      {
        path: ':numero',
        component: InvoicePage,
        title: $localize`:Titre d'onglet d'une facture émise, avant sa lecture (fiche 36)@@billing.pageTitle.invoice:Facture · PsyMate`,
      },
      // Repli : une adresse inconnue du module revient à la liste des factures (et non à /patients).
      { path: '**', redirectTo: '' },
    ],
  },
];

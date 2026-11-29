import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Params, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';

import { ShortcutService } from '../../../core/shortcuts';
import { BillingSummaryStore } from '../data/billing-summary.store';
import {
  BillingHeaderComponent,
  BillingTab,
  NEW_INVOICE_URL,
} from '../ui/billing-header.component';

/**
 * Cadre du module Facturation (fiche 33) : l'en-tête de module (titre, « Nouvelle facture », quatre
 * onglets) au-dessus de la page de l'onglet courant. La touche N ouvre l'éditeur, comme le bouton,
 * sauf sur Réglages où le bouton n'existe pas. L'onglet courant est lu dans `data.billingTab` de la
 * route enfant. Le cadre fournit les chiffres de la facturation (BillingSummaryStore) à ses onglets
 * et les lit à chaque entrée dans le module (l'onglet Factures, qui les affiche, les relit lui-même) :
 * le compteur de « À facturer » vient du bandeau (`billableCount`), relu après chaque écriture. Sur la liste filtrée d'un patient non archivé
 * (fiche 38), « Nouvelle facture » et N ouvrent l'éditeur avec ce patient.
 */
@Component({
  selector: 'pm-billing-page',
  imports: [BillingHeaderComponent, RouterOutlet],
  providers: [BillingSummaryStore],
  templateUrl: './billing.page.html',
  styleUrl: './billing.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly figures = inject(BillingSummaryStore);

  protected readonly tab = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      startWith(null),
      map(() => this.currentTab()),
    ),
    { initialValue: this.currentTab() },
  );
  protected readonly showCreate = computed(() => this.tab() !== 'settings');

  private readonly patientParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('patient'))),
    { initialValue: this.route.snapshot.queryParamMap.get('patient') },
  );

  /** `?patient=` sur la liste des factures, quand la carte dit le patient non archivé. */
  protected readonly newInvoiceQuery = computed<Params | null>(() => {
    const id = this.patientParam();
    const card = this.figures.card();
    if (this.tab() !== 'invoices' || !id || !card) return null;
    return card.patient.id === id && !card.patient.archived ? { patient: id } : null;
  });

  private readonly newLabel = $localize`:Aide des raccourcis (module Facturation)@@billing.shortcut.new:Nouvelle facture`;

  constructor() {
    // L'onglet Factures lit le bandeau lui-même (à chaque retour sur l'onglet) : pas de double appel.
    if (this.tab() !== 'invoices') void this.figures.loadSummary();
    const shortcuts = inject(ShortcutService);
    effect((onCleanup) => {
      if (!this.showCreate()) return;
      const release = shortcuts.register(
        'n',
        () =>
          void this.router.navigate([NEW_INVOICE_URL], {
            queryParams: this.newInvoiceQuery() ?? {},
          }),
        this.newLabel,
      );
      onCleanup(release);
    });
  }

  private currentTab(): BillingTab | null {
    let child = this.route.snapshot.firstChild;
    while (child?.firstChild) child = child.firstChild;
    return (child?.data['billingTab'] as BillingTab | undefined) ?? null;
  }
}

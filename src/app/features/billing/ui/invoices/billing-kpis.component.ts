import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { StateAction, StateComponent, StatusBannerComponent } from '../../../../shared/ui';
import { Loadable, stateKind } from '../../../../shared/util';
import { BillingSummary } from '../../data/billing-summary.model';
import { formatAmount } from '../../data/money';
import { formatMonth } from './invoice-format';
import { RETRY_LABEL, RETRY_MESSAGE } from './invoice-labels';

/**
 * Bandeau de chiffres du cabinet (fiche 33, Structure 1, maquette `.kpis`) : quatre cellules
 * séparées par un filet, valeurs de GET /api/billing/summary affichées telles quelles (aucun
 * calcul) : Encaissé en {mois}, À encaisser, Dont en retard, À facturer (lien « Voir »). Bloc de
 * données à part : son squelette et son erreur (avec « Réessayer », qui ne relit que lui) ne
 * bloquent pas la liste. Sous 600 px : deux chiffres, Encaissé et À encaisser « dont … en retard ».
 */
@Component({
  selector: 'pm-billing-kpis',
  imports: [RouterLink, StateComponent, StatusBannerComponent],
  templateUrl: './billing-kpis.component.html',
  styleUrl: './billing-kpis.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingKpisComponent {
  readonly summary = input.required<Loadable<BillingSummary>>();
  readonly retry = output<void>();

  private readonly locale = inject(LOCALE_ID);

  protected readonly kind = computed(() => stateKind(this.summary()));
  /** Relecture en échec alors que des valeurs sont affichées : elles restent, sous un bandeau. */
  protected readonly stale = computed(
    () => this.summary().status === 'error' && this.summary().data !== null,
  );
  protected readonly data = computed(() => this.summary().data);

  protected readonly view = computed(() => {
    const data = this.data();
    if (!data) return null;
    const locale = this.locale;
    const month = data.month ? formatMonth(data.month, locale) : '';
    const shortMonth = data.month ? formatMonth(data.month, locale, true) : '';
    return {
      collectedTitle: $localize`:Bandeau de la facturation, encaissé du mois (maquette, Encaissé en novembre)@@billing.kpi.collected:Encaissé en ${month}:month:`,
      collectedTitleShort: $localize`:Bandeau mobile, encaissé du mois (maquette, Encaissé en nov.)@@billing.kpi.collectedShort:Encaissé en ${shortMonth}:month:`,
      collected: formatAmount(data.collected, locale),
      outstanding: formatAmount(data.outstanding, locale),
      overdue: formatAmount(data.overdue, locale),
      billableAmount: formatAmount(data.billableAmount, locale),
      data,
    };
  });

  protected readonly errorTitle = $localize`:Erreur du bandeau de chiffres (maquette 01)@@billing.kpi.error:Les chiffres n'ont pas pu être chargés`;
  protected readonly errorMessage = RETRY_MESSAGE;
  protected readonly retryAction: StateAction = {
    label: RETRY_LABEL,
    handler: () => this.retry.emit(),
  };
}

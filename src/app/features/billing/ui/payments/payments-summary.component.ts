import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
} from '@angular/core';

import { barWidths, Period, PaymentTotals } from '../../data/payments.model';
import { formatSignedAmount } from '../../data/money';
import { modeName } from '../invoice/invoice-labels';
import { ModeIconComponent } from '../invoice/mode-icon.component';
import { collectedIn, periodLabel } from './payments-labels';

interface ModeRow {
  mode: string;
  name: string;
  amount: string;
  /** Longueur de la barre, en pour cent du mode le plus élevé. */
  width: number;
}

/**
 * Résumé du journal (fiche 37, Structure 2 ; maquette facturation/05, `.panel.sum`) : à gauche
 * *Encaissé en {période}* (montant, « n paiements », « n remboursements déduits » s'il y en a) ; à
 * droite une ligne par mode (icône et nom, barre `primary` proportionnelle au mode le plus élevé,
 * montant). Tout vient de `totals` (toute la période et le mode demandés) : aucune addition. La
 * répartition est une liste ; la barre est décorative. Sans mode sur la période, la carte n'a que
 * sa partie gauche (`solo`) ; sous 600 px, seulement le total.
 */
@Component({
  selector: 'pm-payments-summary',
  imports: [ModeIconComponent],
  templateUrl: './payments-summary.component.html',
  styleUrl: './payments-summary.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentsSummaryComponent {
  readonly totals = input.required<PaymentTotals>();
  readonly period = input.required<Period>();

  private readonly locale = inject(LOCALE_ID);

  protected readonly title = computed(() => collectedIn(periodLabel(this.period(), this.locale)));
  protected readonly amount = computed(() => formatSignedAmount(this.totals().amount, this.locale));
  protected readonly rows = computed<ModeRow[]>(() => {
    const byMode = this.totals().byMode;
    const widths = barWidths(byMode);
    return byMode.map((entry, i) => ({
      mode: entry.mode,
      name: modeName(entry.mode),
      amount: formatSignedAmount(entry.amount, this.locale),
      width: widths[i],
    }));
  });
}

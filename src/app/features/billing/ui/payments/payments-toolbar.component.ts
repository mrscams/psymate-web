import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';

import { textDirection } from '../../../../core/i18n';
import { PaymentModeCode } from '../../data/invoice-draft.model';
import { Period, PERIOD_SCOPES, PeriodScope } from '../../data/payments.model';
import { PAID_MODE_LABELS } from '../editor/editor-labels';
import {
  ALL_MODES_LABEL,
  PAYMENTS_MESSAGES,
  PERIOD_ARROWS,
  periodLabel,
  SCOPE_LABELS,
} from './payments-labels';

/** Modes proposés par le groupe, dans l'ordre de la maquette ; « Autre » à part. */
const MODES: readonly PaymentModeCode[] = ['transfer', 'cheque', 'cash', 'card'];

interface ModeButton {
  key: PaymentModeCode | 'all';
  label: string;
}

/**
 * Barre d'outils du journal (fiche 37, Structure 1 ; maquette facturation/05) : groupe *période*
 * (flèches nommées, libellé courant annoncé par `aria-live`), groupe *étendue* (Mois · Trimestre ·
 * Année), groupe *mode* (Tous · Virement · Chèque · Espèces · Carte, « Autre » s'il existe sur la
 * période), puis « Exporter le journal » à contour. Sous 600 px : période et étendue sur toute la
 * largeur, modes dans une liste (« Mode de paiement »), export dans le menu « Plus d'actions ».
 * Composant d'affichage : les valeurs viennent de l'URL par la page, chaque changement remonte.
 */
@Component({
  selector: 'pm-payments-toolbar',
  imports: [MatMenuModule],
  templateUrl: './payments-toolbar.component.html',
  styleUrl: './payments-toolbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentsToolbarComponent {
  readonly period = input.required<Period>();
  readonly mode = input<PaymentModeCode | null>(null);
  /** « Autre » proposé (au moins un paiement de ce mode sur la période, ou filtre posé). */
  readonly showOther = input(false);

  readonly shift = output<number>();
  readonly scopeChange = output<PeriodScope>();
  readonly modeChange = output<PaymentModeCode | null>();
  readonly exportJournal = output<void>();

  private readonly locale = inject(LOCALE_ID);
  private readonly nextKey = textDirection(this.locale) === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  private readonly previousKey = this.nextKey === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight';

  protected readonly scopes = PERIOD_SCOPES.map((key) => ({ key, label: SCOPE_LABELS[key] }));
  protected readonly label = computed(() => periodLabel(this.period(), this.locale, true));
  protected readonly arrows = computed(() => PERIOD_ARROWS[this.period().scope]);
  protected readonly modes = computed<ModeButton[]>(() => [
    { key: 'all', label: ALL_MODES_LABEL },
    ...[...MODES, ...(this.showOther() ? (['other'] as const) : [])].map((key) => ({
      key,
      label: PAID_MODE_LABELS[key],
    })),
  ]);

  protected readonly exportLabel = PAYMENTS_MESSAGES.exportJournal;
  protected readonly moreLabel = $localize`:Menu de la page des paiements sous 600 px (maquette 05)@@billing.payments.more:Plus d'actions`;

  protected modePressed(key: PaymentModeCode | 'all'): boolean {
    return key === 'all' ? this.mode() === null : this.mode() === key;
  }

  protected chooseMode(key: PaymentModeCode | 'all'): void {
    const next = key === 'all' ? null : key;
    if (next !== this.mode()) this.modeChange.emit(next);
  }

  protected chooseScope(scope: PeriodScope): void {
    if (scope !== this.period().scope) this.scopeChange.emit(scope);
  }

  protected onModeSelect(event: Event): void {
    this.chooseMode((event.target as HTMLSelectElement).value as PaymentModeCode | 'all');
  }

  /** ← → dans un groupe (design/arabe.md §6 : inversées de droite à gauche). */
  protected onSegmentKeydown(event: KeyboardEvent): void {
    if (event.key !== this.nextKey && event.key !== this.previousKey) return;
    const buttons = [
      ...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
    ];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index === -1) return;
    event.preventDefault();
    const step = event.key === this.nextKey ? 1 : -1;
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
  }
}

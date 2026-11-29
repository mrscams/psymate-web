import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  model,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { formatLocale } from '../../../core/i18n';
import { StateAction, StateComponent } from '../../../shared/ui';
import { StateKind } from '../../../shared/util';
import {
  CloseBillingContext,
  closeDefaultMode,
  PaymentModeCode,
} from '../data/patient-shell.model';
import { PaymentModeIconComponent } from './payment-mode-icon.component';

/** Libellés des modes de paiement (fiche 36, maquette facturation/06). */
const MODE_NAMES: Record<PaymentModeCode, () => string> = {
  cash: () =>
    $localize`:Mode de paiement espèces, clôture de séance@@patientShell.close.billing.mode.cash:Espèces`,
  cheque: () =>
    $localize`:Mode de paiement chèque, clôture de séance@@patientShell.close.billing.mode.cheque:Chèque`,
  transfer: () =>
    $localize`:Mode de paiement virement, clôture de séance@@patientShell.close.billing.mode.transfer:Virement`,
  card: () =>
    $localize`:Mode de paiement carte, clôture de séance@@patientShell.close.billing.mode.card:Carte`,
  other: () =>
    $localize`:Mode de paiement autre, clôture de séance@@patientShell.close.billing.mode.other:Autre`,
};

/**
 * Les deux lignes à cases du panneau de clôture (M15-22, fiche 38 Points d'entrée 2, maquette
 * facturation/06) : « Ajouter à « À facturer » », avec la prestation par défaut et le tarif servis
 * par l'API en secondaire ; « Réglée en séance », décrite par sa conséquence, qui révèle le mode de
 * paiement (modes acceptés des réglages plus « Autre », puces à choix unique de la fiche 36) sans
 * déplacer le focus. Trois états : chargement, erreur (Réessayer), vide = aucun tarif (pas de case,
 * une ligne d'aide mène aux réglages). Composant d'affichage : les choix remontent par `model()`,
 * le panneau les passe au store, qui joue la facturation après la clôture.
 */
@Component({
  selector: 'pm-close-billing',
  imports: [PaymentModeIconComponent, RouterLink, StateComponent],
  templateUrl: './close-billing.component.html',
  styleUrl: './close-billing.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CloseBillingComponent {
  readonly state = input.required<StateKind | null>();
  readonly context = input.required<CloseBillingContext | null>();
  readonly retry = input.required<StateAction>();
  /** « Ajouter à « À facturer » » : cochée par défaut quand un tarif s'applique. */
  readonly billable = model(true);
  /** « Réglée en séance » : décochée par défaut. */
  readonly paidNow = model(false);
  readonly mode = model<PaymentModeCode | null>(null);

  private readonly locale = inject(LOCALE_ID);

  protected readonly groupLabel = $localize`:Groupe des cases de facturation du panneau de clôture@@patientShell.close.billing.group:Facturation`;
  protected readonly errorTitle = $localize`:Erreur du bloc facturation du panneau de clôture@@patientShell.close.billing.error:Impossible de lire le tarif de la séance`;

  /** Réglages incomplets : « Réglée en séance » échouerait à coup sûr (422), elle est désactivée. */
  protected readonly incomplete = computed(() => this.context()?.settingsIncomplete === true);

  /** Tarif en centimes de l'API, affiché par la locale de formatage (G Q73), jamais calculé. */
  protected readonly rateText = computed(() => {
    const rate = this.context()?.rate;
    if (rate == null) return '';
    return new Intl.NumberFormat(formatLocale(this.locale), {
      style: 'currency',
      currency: 'EUR',
    }).format(rate / 100);
  });

  protected setBillable(checked: boolean): void {
    this.billable.set(checked);
    // Une séance qu'on ne facture pas n'est pas réglée en séance : la seconde case se décoche.
    if (!checked) this.paidNow.set(false);
  }

  /** Cochée : le mode de paiement apparaît, le premier mode accepté choisi ; le focus ne bouge pas. */
  protected setPaidNow(checked: boolean): void {
    this.paidNow.set(checked);
    if (checked && !this.mode()) this.mode.set(closeDefaultMode(this.context()?.modes ?? []));
  }

  protected modeName(mode: PaymentModeCode): string {
    return MODE_NAMES[mode]();
  }
}

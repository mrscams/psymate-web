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
import { initials, Loadable, stateKind } from '../../../../shared/util';
import { PatientBilling } from '../../data/billing-summary.model';
import { formatAmount } from '../../data/money';
import { formatDay } from './invoice-format';
import { RETRY_LABEL, RETRY_MESSAGE } from './invoice-labels';

/**
 * Carte du patient de la liste filtrée (fiche 38, Structure 1, maquette facturation/06), à la place
 * du bandeau du cabinet : en-tête (pastille, nom, « Patient archivé », destinataire des factures,
 * « Modifier dans la fiche », « Ouvrir le dossier »), puis trois chiffres de GET
 * /api/patients/{id}/billing, affichés tels quels : Reste dû, À facturer, Tarif de la séance.
 * Région nommée par le patient ; les chiffres sont une liste de termes et de valeurs. Trois états.
 */
@Component({
  selector: 'pm-patient-billing-card',
  imports: [RouterLink, StateComponent, StatusBannerComponent],
  templateUrl: './patient-billing-card.component.html',
  styleUrl: './patient-billing-card.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatientBillingCardComponent {
  readonly card = input.required<Loadable<PatientBilling>>();
  readonly retry = output<void>();

  private readonly locale = inject(LOCALE_ID);

  protected readonly kind = computed(() => stateKind(this.card()));
  /** Relecture en échec alors que des valeurs sont affichées : elles restent, sous un bandeau. */
  protected readonly stale = computed(
    () => this.card().status === 'error' && this.card().data !== null,
  );

  protected readonly view = computed(() => {
    const card = this.card().data;
    if (!card) return null;
    const locale = this.locale;
    const address = (card.recipient.addressLines ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join(', ');
    return {
      card,
      initials: initials(card.patient.displayName),
      address,
      balance: formatAmount(card.balanceDue, locale),
      nextDue: card.nextDueOn ? formatDay(card.nextDueOn, locale) : null,
      rate: card.rate !== null ? formatAmount(card.rate, locale) : null,
      fiche: ['/patients', card.patient.id, 'fiche'],
      folder: ['/patients', card.patient.id],
    };
  });

  protected readonly errorTitle = $localize`:Erreur de la carte du patient (maquette 06)@@billing.patientCard.error:La carte du patient n'a pas pu être chargée`;
  protected readonly errorMessage = RETRY_MESSAGE;
  protected readonly retryAction: StateAction = {
    label: RETRY_LABEL,
    handler: () => this.retry.emit(),
  };
}

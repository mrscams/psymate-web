import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { StateComponent } from '../../../../shared/ui';
import { Loadable, stateKind } from '../../../../shared/util';
import { BillingService, formatDuration } from '../../data/billing-settings.model';
import { formatAmount } from '../../data/money';

/**
 * Tableau des prestations (fiche 39, Structure 5 ; maquette 07) : Désignation sur la facture ·
 * Durée · Tarif · Par défaut (bouton radio) · modifier, puis « Ajouter une prestation ». Trois
 * états (chargement, erreur avec « Réessayer », aucune prestation). Le bouton radio d'une autre
 * prestation la rend par défaut tout de suite (la page appelle le store) ; celui de la prestation
 * par défaut ne se décoche pas.
 */
@Component({
  selector: 'pm-services-table',
  imports: [StateComponent],
  templateUrl: './services-table.component.html',
  styleUrl: './services-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServicesTableComponent {
  readonly services = input.required<Loadable<BillingService[]>>();
  readonly locale = input.required<string>();
  /** Écriture en cours : les boutons radio attendent la relecture. */
  readonly busy = input(false);

  readonly add = output<void>();
  readonly edit = output<BillingService>();
  readonly makeDefault = output<BillingService>();
  readonly retry = output<void>();

  protected readonly kind = computed(() => stateKind(this.services()));
  protected readonly rows = computed(() => this.services().data ?? []);

  protected readonly errorTitle = $localize`:Titre de l'erreur de chargement des prestations@@billing.settings.services.errorTitle:Impossible de charger les prestations`;
  protected readonly emptyTitle = $localize`:Titre de l'état vide des prestations@@billing.settings.services.emptyTitle:Aucune prestation`;
  protected readonly emptyMessage = $localize`:Message de l'état vide des prestations@@billing.settings.services.emptyMessage:Ajoutez au moins une prestation pour émettre une facture.`;
  protected readonly retryAction = {
    label: $localize`:Bouton réessayer du chargement des prestations@@billing.settings.services.retry:Réessayer`,
    handler: () => this.retry.emit(),
  };
  protected readonly groupLabel = $localize`:Étiquette du groupe de boutons radio des prestations@@billing.settings.services.defaultGroup:Prestation par défaut`;

  protected price(service: BillingService): string {
    return formatAmount(service.price, this.locale());
  }

  protected duration(service: BillingService): string {
    return service.durationMin === null ? '' : formatDuration(service.durationMin, this.locale());
  }

  protected choose(service: BillingService): void {
    if (!service.isDefault) this.makeDefault.emit(service);
  }
}

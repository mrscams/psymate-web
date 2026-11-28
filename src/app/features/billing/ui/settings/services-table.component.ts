import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { StateComponent } from '../../../../shared/ui';
import { Loadable, stateKind } from '../../../../shared/util';
import { BillingService, formatDuration } from '../../data/billing-settings.model';
import { formatAmount } from '../../data/money';

/**
 * Tableau des prestations (fiche 39, Structure 5 ; maquette 07) : Désignation sur la facture ·
 * Durée · Tarif · Par défaut (bouton radio) · modifier, puis « Ajouter une prestation ». Trois
 * états (chargement, erreur avec « Réessayer », aucune prestation). Groupe de boutons radio natif :
 * choisir une autre prestation (clic, espace ou flèche) la rend par défaut tout de suite (la page
 * appelle le store, un envoi à la fois) ; celui de la prestation par défaut ne se décoche pas. Les
 * boutons radio ne sont jamais désactivés pendant l'envoi : le focus reste où il est, et revient
 * sur le même bouton radio quand la liste relue change l'ordre des lignes.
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
  /** Écriture en cours (aria-busy sur les lignes) ; les boutons radio restent actifs. */
  readonly busy = input(false);

  readonly add = output<void>();
  readonly edit = output<BillingService>();
  readonly makeDefault = output<BillingService>();
  readonly retry = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Prestation dont le bouton radio a le focus. */
  protected readonly focused = signal<string | null>(null);

  constructor() {
    // Relecture : la prestation par défaut passe en tête et sa ligne est déplacée dans le DOM, ce
    // qui retire le focus ; il revient sur le bouton radio qui l'avait.
    afterRenderEffect(() => {
      this.rows();
      const id = this.focused();
      const doc = this.host.nativeElement.ownerDocument;
      if (!id || (doc.activeElement && doc.activeElement !== doc.body)) return;
      this.host.nativeElement
        .querySelector<HTMLInputElement>(`input[data-service="${id}"]`)
        ?.focus();
    });
  }

  /** Le focus part ailleurs (vers un autre élément) : plus rien à rendre. */
  protected left(event: FocusEvent): void {
    if (event.relatedTarget) this.focused.set(null);
  }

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

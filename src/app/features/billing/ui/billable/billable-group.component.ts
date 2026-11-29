import { NgTemplateOutlet } from '@angular/common';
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

import { initials, LoadStatus, uniqueId } from '../../../../shared/util';
import {
  BillableGroup,
  BillableSessionPatch,
  checkState,
  DatedSession,
  lacksRate,
  selectableIds,
} from '../../data/billable.model';
import { BillableOutcome } from '../../data/billable.store';
import { BillingService } from '../../data/billing-settings.model';
import { groupDetails, missingRateMessage, sessionCount } from './billable-format';
import { BillableTableComponent, SessionToggle } from './billable-table.component';

/** Ce qu'émet la case d'un groupe : ses séances cochables et le nouvel état. */
export interface GroupToggle {
  ids: string[];
  checked: boolean;
}

/**
 * Carte d'un patient de « À facturer » (fiche 34, Structure 2 ; maquette facturation/02), région
 * nommée par le patient. En-tête sur surface-raised : case du groupe (trois états), initiales, nom,
 * ligne secondaire (tarif servi « 60,00 € la séance », dernière facture, brouillons en cours) ; au
 * bout, le nombre de séances et « Facturer » (brouillon de ce patient avec toutes ses séances, puis
 * l'éditeur). Aucun total de groupe : le contrat n'en sert pas et l'écran n'additionne rien
 * (G Q69). Sans tarif : avertissement (icône et texte warning) à la place de la ligne secondaire,
 * cases inactives décrites par lui, « Renseigner le tarif » (réglages, rubrique Prestations) à la
 * place de « Facturer ». Patient archivé : puce « Patient archivé », lecture seule (ni case, ni
 * « Facturer », ni menu). `problem` : refus du serveur sur ce groupe (`422 RATE_REQUIRED`).
 */
@Component({
  selector: 'pm-billable-group',
  imports: [NgTemplateOutlet, RouterLink, BillableTableComponent],
  templateUrl: './billable-group.component.html',
  styleUrl: './billable-group.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillableGroupComponent {
  readonly group = input.required<BillableGroup>();
  readonly selected = input.required<ReadonlySet<string>>();
  readonly rateFor = input<string | null>(null);
  readonly services = input<readonly BillingService[]>([]);
  readonly servicesStatus = input<LoadStatus>('loaded');
  readonly retryServices = output<void>();
  readonly busy = input(false);
  /** Message d'un refus sur ce groupe (422 RATE_REQUIRED), ou null. */
  readonly problem = input<string | null>(null);
  readonly save =
    input.required<
      (sessionEntryId: string, patch: BillableSessionPatch) => Promise<BillableOutcome>
    >();
  readonly toggledGroup = output<GroupToggle>();
  readonly toggled = output<SessionToggle>();
  readonly invoice = output<BillableGroup>();
  readonly changeRate = output<string>();
  readonly rateClosed = output<boolean>();
  readonly dismissed = output<DatedSession>();

  private readonly locale = inject(LOCALE_ID);
  protected readonly warningId = uniqueId('pm-billable-rate');

  protected readonly rows = computed<DatedSession[]>(() =>
    this.group().sessions.map((session) => ({ group: this.group(), session })),
  );
  protected readonly ids = computed(() => selectableIds(this.group()));
  protected readonly state = computed(() => checkState(this.ids(), this.selected()));
  protected readonly archived = computed(() => this.group().patient.archived);
  protected readonly missing = computed(() => lacksRate(this.group()));
  protected readonly initials = computed(() => initials(this.group().patient.displayName));
  protected readonly details = computed(() => groupDetails(this.group(), this.locale).join(' · '));
  protected readonly warning = computed(() => missingRateMessage(this.group()));
  protected readonly count = computed(() => sessionCount(this.group().sessions.length));

  /** Nom de la région : le patient, et « patient archivé » en lecture seule (maquette 02). */
  protected readonly regionLabel = computed(() => {
    const name = this.group().patient.displayName;
    return this.archived()
      ? $localize`:Nom de la région d'un groupe en lecture seule (maquette 02)@@billing.billable.group.archivedLabel:${name}:name:, patient archivé`
      : name;
  });

  /** Case du groupe : « Hélène R., 2 séances » ; son état (cochée, mixte) est celui de la case. */
  protected readonly checkLabel = computed(
    () => `${this.group().patient.displayName}, ${this.count()}`,
  );

  protected readonly invoiceLabel = computed(() => {
    const name = this.group().patient.displayName;
    return $localize`:Nom accessible de « Facturer » sur un groupe@@billing.billable.invoiceLabel:Facturer ${name}:name:`;
  });

  protected onGroupToggle(event: Event): void {
    this.toggledGroup.emit({
      ids: this.ids(),
      checked: (event.target as HTMLInputElement).checked,
    });
  }
}

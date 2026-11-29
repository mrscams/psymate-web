import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';

import { StateAction, StateComponent } from '../../../../shared/ui';
import { initials, Loadable, stateKind, uniqueId } from '../../../../shared/util';
import { DismissedSession, SelectionSummary } from '../../data/billable.model';
import { RETRY_LABEL } from '../invoices/invoice-labels';
import { dismissedView, DismissedView, sessionCount, TO_FIX } from './billable-format';

/**
 * Rail droit de « À facturer » (fiche 34, Structure 3 ; maquette facturation/02), 300 px.
 * « Ce qui sera créé » : la phrase, puis les patients choisis (un brouillon chacun) avec leur nombre
 * de séances, puis « n brouillons · n séances » ; vide : « Sélectionnez des séances pour préparer
 * leurs factures. ». Aucun total : le contrat ne sert ni total de sélection ni total général, et
 * l'écran n'additionne rien (G Q69). « Écartées » : le nombre servi (`dismissedCount`, 90 derniers
 * jours) et « Les afficher », qui déplie la liste (`…/dismissed`), chaque ligne avec « Remettre à
 * facturer ». La liste dépliée a ses trois états.
 */
@Component({
  selector: 'pm-billable-rail',
  imports: [StateComponent],
  templateUrl: './billable-rail.component.html',
  styleUrl: './billable-rail.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillableRailComponent {
  readonly selection = input.required<SelectionSummary>();
  readonly dismissedCount = input(0);
  readonly dismissed = input.required<Loadable<DismissedSession[]>>();
  readonly open = input(false);
  readonly busy = input(false);
  readonly toggleOpen = output<void>();
  readonly restore = output<DismissedSession>();
  readonly retry = output<void>();

  private readonly locale = inject(LOCALE_ID);
  protected readonly listId = uniqueId('pm-billable-dismissed');

  protected readonly patients = computed(() =>
    this.selection().patients.map((item) => ({
      id: item.patient.id,
      name: item.patient.displayName,
      initials: initials(item.patient.displayName),
      count: sessionCount(item.sessionCount),
    })),
  );

  protected readonly totals = computed(() => {
    const drafts = this.selection().patients.length;
    const draftsText =
      drafts === 1
        ? $localize`:Rail « Ce qui sera créé », un brouillon (maquette 02)@@billing.billable.rail.drafts.one:1 brouillon`
        : $localize`:Rail « Ce qui sera créé », brouillons (maquette 02)@@billing.billable.rail.drafts.many:${drafts}:count: brouillons`;
    return `${draftsText} · ${sessionCount(this.selection().sessionCount)}`;
  });

  protected readonly dismissedText = computed(() => {
    const count = this.dismissedCount();
    if (count === 0) {
      return $localize`:Rail « Écartées », aucune (proposé)@@billing.billable.dismissed.none:Aucune séance marquée « ne pas facturer » ces 90 derniers jours.`;
    }
    return count === 1
      ? $localize`:Rail « Écartées », une séance (maquette 02, 90 jours du contrat)@@billing.billable.dismissed.one:1 séance marquée « ne pas facturer » ces 90 derniers jours.`
      : $localize`:Rail « Écartées » (maquette 02, 90 jours du contrat)@@billing.billable.dismissed.many:${count}:count: séances marquées « ne pas facturer » ces 90 derniers jours.`;
  });

  protected readonly rows = computed<{ session: DismissedSession; view: DismissedView }[]>(() =>
    (this.dismissed().data ?? []).map((session) => ({
      session,
      view: dismissedView(session, this.locale),
    })),
  );
  protected readonly kind = computed(() => stateKind(this.dismissed()));

  protected readonly toFix = TO_FIX;
  protected readonly emptyTitle = $localize`:Liste « Écartées » vide (proposé)@@billing.billable.dismissed.empty:Aucune séance écartée`;
  protected readonly errorTitle = $localize`:Erreur de la liste « Écartées » (proposé)@@billing.billable.dismissed.error:Les séances écartées n'ont pas pu être chargées`;
  protected readonly retryAction: StateAction = {
    label: RETRY_LABEL,
    handler: () => this.retry.emit(),
  };

  protected restoreLabel(row: { view: DismissedView }): string {
    const name = row.view.patientName;
    const date = `${row.view.weekday} ${row.view.digits}`;
    return $localize`:Nom accessible de « Remettre à facturer »@@billing.billable.restoreLabel:Remettre à facturer la séance de ${name}:name: du ${date}:date:`;
  }
}

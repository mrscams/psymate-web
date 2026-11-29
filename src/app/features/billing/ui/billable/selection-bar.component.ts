import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { SelectionSummary } from '../../data/billable.model';

/**
 * Barre flottante de sélection de « À facturer » (fiche 34, Structure 4 ; maquette facturation/02,
 * `.floatbar`) : surface-raised, filet subtil, rayon 12, ombre 8, en bas de la page, visible dès
 * qu'une case est cochée. « n séances sélectionnées », « n patients », « Tout désélectionner »,
 * bouton plein « Créer n brouillons » (« Créer le brouillon » au singulier). Le nombre est annoncé
 * par une région `role="status"` présente dès l'arrivée sur la page (vide tant que rien n'est
 * coché), sans prendre le focus. Aucun total : la sélection n'a pas de montant servi (G Q69).
 * Sous 600 px, barre du bas.
 */
@Component({
  selector: 'pm-billable-selection-bar',
  templateUrl: './selection-bar.component.html',
  styleUrl: './selection-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectionBarComponent {
  readonly selection = input.required<SelectionSummary>();
  readonly busy = input(false);
  readonly clear = output<void>();
  readonly create = output<void>();

  protected readonly shown = computed(() => this.selection().sessionCount > 0);

  protected readonly sessions = computed(() => {
    const count = this.selection().sessionCount;
    return count === 1
      ? $localize`:Barre de sélection, une séance (maquette 02)@@billing.billable.bar.sessions.one:1 séance sélectionnée`
      : $localize`:Barre de sélection (maquette 02)@@billing.billable.bar.sessions.many:${count}:count: séances sélectionnées`;
  });

  protected readonly patients = computed(() => {
    const count = this.selection().patients.length;
    return count === 1
      ? $localize`:Barre de sélection, un patient (maquette 02)@@billing.billable.bar.patients.one:1 patient`
      : $localize`:Barre de sélection, patients (maquette 02)@@billing.billable.bar.patients.many:${count}:count: patients`;
  });

  protected readonly createLabel = computed(() => {
    const count = this.selection().patients.length;
    return count === 1
      ? $localize`:Bouton de la barre de sélection, un brouillon (fiche 34)@@billing.billable.bar.create.one:Créer le brouillon`
      : $localize`:Bouton de la barre de sélection (fiche 34)@@billing.billable.bar.create.many:Créer ${count}:count: brouillons`;
  });
}

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { DisplayStatus } from '../../data/invoices.model';
import { STATUS_LABELS } from './invoice-labels';

/**
 * Statut d'une facture (fiche 33, table « Statuts », maquette `.st`) : une icône décorative et un
 * mot, jamais la couleur seule. Brouillon et Annulée en `surface-sunken` / `text-secondary`, À régler
 * et Payée en partie en `info`, Payée en `success`, En retard en `warning` (jamais `danger`), Avoir à
 * contour `border-strong`. Annulée : le mot n'est pas barré (seul le numéro l'est, dans la ligne).
 */
@Component({
  selector: 'pm-invoice-status',
  template: `
    <span [class]="'st ' + status()">
      <svg
        class="ic"
        [class.pm-flip-rtl]="status() === 'credit'"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        @switch (status()) {
          @case ('draft') {
            <circle cx="12" cy="12" r="8.5" stroke-dasharray="3 3.2" />
          }
          @case ('due') {
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 7.5V12l3 2" />
          }
          @case ('partial') {
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 3.5a8.5 8.5 0 0 0 0 17z" class="fill" />
          }
          @case ('paid') {
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          }
          @case ('late') {
            <path d="M12 3.5 2.5 20h19L12 3.5z" />
            <path d="M12 10v4.5" />
            <circle cx="12" cy="17.3" r=".5" />
          }
          @case ('void') {
            <circle cx="12" cy="12" r="8.5" />
            <path d="m6 18 12-12" />
          }
          @case ('credit') {
            <path d="M9 7 4.5 11.5 9 16" />
            <path d="M4.5 11.5H14a5.5 5.5 0 0 1 0 11h-2" />
          }
        }
      </svg>
      <span class="word">{{ label() }}</span>
    </span>
  `,
  styleUrl: './invoice-status.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoiceStatusComponent {
  readonly status = input.required<DisplayStatus>();
  protected readonly label = computed(() => STATUS_LABELS[this.status()]);
}

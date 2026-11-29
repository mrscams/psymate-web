import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { PaymentModeCode } from '../data/patient-shell.model';

/**
 * Icône d'un mode de paiement dans le panneau de clôture (maquette facturation/06 : espèces,
 * chèque, virement, carte), décorative : le mode est toujours écrit à côté. « Autre » n'a pas
 * d'icône. Mêmes tracés que la maquette ; propre à patient-shell (aucun import de billing, G Q68).
 */
@Component({
  selector: 'pm-payment-mode-icon',
  template: `
    @if (mode() !== 'other') {
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        @switch (mode()) {
          @case ('cash') {
            <rect x="3" y="6.5" width="18" height="11" rx="2" />
            <circle cx="12" cy="12" r="2.5" />
          }
          @case ('cheque') {
            <rect x="3" y="6.5" width="18" height="11" rx="2" />
            <path d="M6.5 14.5c1.5-3 2.5 2 4 0s1.5-1 2.5 0M15 10.5h3" />
          }
          @case ('transfer') {
            <path d="M3.5 9.5 12 4l8.5 5.5M5 10v8M9.7 10v8M14.3 10v8M19 10v8M3.5 20h17" />
          }
          @case ('card') {
            <rect x="3" y="5.5" width="18" height="13" rx="2" />
            <path d="M3 10h18M7 15h3" />
          }
        }
      </svg>
    }
  `,
  styles: `
    :host {
      display: inline-grid;
      place-items: center;
      flex: none;
    }

    svg {
      width: 16px;
      height: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentModeIconComponent {
  readonly mode = input.required<PaymentModeCode>();
}

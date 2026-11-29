import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  LOCALE_ID,
  output,
  untracked,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { textDirection } from '../../../../core/i18n';
import { DateFieldComponent } from '../../../../shared/ui/date-field';
import { uniqueId } from '../../../../shared/util';
import { BillableView, CheckState } from '../../data/billable.model';

/**
 * Barre d'outils de « À facturer » (fiche 34, Structure 1 ; maquette facturation/02, `.quick`) :
 * « Tout sélectionner » (trois états), groupe segmenté *Par patient · Par date* (←/→ d'un bouton à
 * l'autre, inversés de droite à gauche, docs/design/arabe.md §6), à droite « Séances » et le champ
 * de date « Jusqu'au … » (champ date partagé). Une date lisible part dans l'URL (`?jusqu=`).
 */
@Component({
  selector: 'pm-billable-toolbar',
  imports: [ReactiveFormsModule, DateFieldComponent],
  templateUrl: './billable-toolbar.component.html',
  styleUrl: './billable-toolbar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillableToolbarComponent {
  readonly allState = input<CheckState>('none');
  /** Rien à cocher (liste vide, sans tarif ou archivée) : « Tout sélectionner » inactif. */
  readonly allDisabled = input(false);
  readonly view = input<BillableView>('patient');
  /** Jour limite affiché (AAAA-MM-JJ). */
  readonly until = input.required<string>();
  readonly toggleAll = output<boolean>();
  readonly viewChange = output<BillableView>();
  readonly untilChange = output<string>();

  private readonly locale = inject(LOCALE_ID);
  private readonly nextKey = textDirection(this.locale) === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  private readonly previousKey = this.nextKey === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight';
  protected readonly dateId = uniqueId('pm-billable-until');
  protected readonly date = new FormControl<string | null>(null);

  constructor() {
    effect(() => {
      const until = this.until();
      untracked(() => {
        if (this.date.value !== until) this.date.setValue(until, { emitEvent: false });
      });
    });
    const subscription = this.date.valueChanges.subscribe((value) => {
      if (value && this.date.valid && value !== this.until()) this.untilChange.emit(value);
    });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  protected onAll(event: Event): void {
    this.toggleAll.emit((event.target as HTMLInputElement).checked);
  }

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

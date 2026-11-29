import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime } from 'rxjs';

import { initials, uniqueId } from '../../../../shared/util';
import { PatientChoice } from '../../data/invoice-draft.model';
import { BillingPatientSearchStore } from '../../data/patient-search.store';

/** Délai de la recherche déclenchée par la saisie (comme le sélecteur de l'agenda, fiche 15b). */
export const PATIENT_SEARCH_DEBOUNCE_MS = 300;

/**
 * Champ Patient de l'éditeur (fiche 35, Structure 2 ; maquette 03, `.mf` « Patient ») : liste à
 * saisie assistée parmi les patients actifs, en `combobox` avec sa liste `listbox` (↓ ↑ parcourent,
 * Entrée choisit, Échap ferme), sur le modèle du sélecteur de l'agenda (sans l'importer). Le patient
 * choisi s'affiche dans le champ avec sa pastille d'initiales ; taper cherche un autre patient, la
 * sortie du champ sans choix rend le nom du patient choisi.
 */
@Component({
  selector: 'pm-billing-patient-field',
  imports: [ReactiveFormsModule],
  providers: [BillingPatientSearchStore],
  templateUrl: './patient-field.component.html',
  styleUrl: './patient-field.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatientFieldComponent {
  readonly inputId = input.required<string>();
  readonly label = input.required<string>();
  readonly chosen = input<PatientChoice | null>(null);
  readonly invalid = input(false);
  /** Identifiant du message d'erreur, relié par aria-describedby. */
  readonly errorId = input<string | null>(null);
  readonly disabled = input(false);
  readonly picked = output<PatientChoice>();

  protected readonly store = inject(BillingPatientSearchStore);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  protected readonly listboxId = uniqueId('billing-patients');
  protected readonly placeholder = $localize`:Champ patient vide de l'éditeur de facture (maquette 03)@@billing.editor.patient.placeholder:Choisir un patient`;
  protected readonly searching = $localize`:Recherche de patient en cours (éditeur de facture)@@billing.editor.patient.searching:Recherche…`;
  protected readonly searchFailed = $localize`:Recherche de patient en erreur (éditeur de facture)@@billing.editor.patient.failed:La recherche n'a pas abouti. Réessayez.`;
  protected readonly none = $localize`:Recherche de patient sans résultat (éditeur de facture)@@billing.editor.patient.none:Aucun patient actif ne correspond.`;

  protected readonly text = new FormControl('', { nonNullable: true });
  protected readonly listOpen = signal(false);
  protected readonly activeIndex = signal(-1);
  /** Le texte du champ est le nom du patient choisi (pastille affichée). */
  protected readonly showsChosen = signal(false);

  protected readonly results = computed(() => this.store.results().data ?? []);
  protected readonly activeId = computed(() => {
    const index = this.activeIndex();
    return index >= 0 && this.listOpen() ? `${this.listboxId}-${index}` : null;
  });
  protected readonly badge = computed(() => initials(this.chosen()?.displayName ?? ''));

  constructor() {
    // Le patient choisi (relu du brouillon) s'écrit dans le champ.
    effect(() => {
      const chosen = this.chosen();
      untracked(() => this.restore(chosen));
    });
    effect(() => {
      const disabled = this.disabled();
      untracked(() => (disabled ? this.text.disable() : this.text.enable()));
    });
    this.text.valueChanges
      .pipe(debounceTime(PATIENT_SEARCH_DEBOUNCE_MS), takeUntilDestroyed())
      .subscribe((query) => {
        if (this.showsChosen()) return;
        this.activeIndex.set(-1);
        void this.store.search(query);
      });
  }

  /** Rend au champ le patient choisi (changement refusé par le serveur). */
  reset(): void {
    this.listOpen.set(false);
    this.store.clear();
    this.restore(this.chosen());
  }

  focus(): void {
    this.field().nativeElement.focus();
  }

  protected onInput(): void {
    this.showsChosen.set(false);
    this.listOpen.set(this.text.value.trim().length > 0);
  }

  /** Sortie du champ sans choix : le nom du patient choisi revient. */
  protected onBlur(): void {
    this.listOpen.set(false);
    if (!this.showsChosen()) this.restore(this.chosen());
  }

  protected choose(patient: PatientChoice): void {
    this.listOpen.set(false);
    this.activeIndex.set(-1);
    this.store.clear();
    this.text.setValue(patient.displayName, { emitEvent: false });
    this.showsChosen.set(true);
    this.picked.emit(patient);
  }

  /** Clavier : ↓ ↑ parcourent la liste, Entrée choisit, Échap la ferme. */
  protected onKey(event: KeyboardEvent): void {
    const count = this.results().length;
    switch (event.key) {
      case 'ArrowDown':
        if (count === 0) return;
        event.preventDefault();
        this.listOpen.set(true);
        this.activeIndex.update((index) => (index + 1) % count);
        return;
      case 'ArrowUp':
        if (count === 0) return;
        event.preventDefault();
        this.activeIndex.update((index) => (index <= 0 ? count - 1 : index - 1));
        return;
      case 'Enter': {
        const option = this.results()[this.activeIndex()];
        if (!this.listOpen() || !option) return;
        event.preventDefault();
        this.choose(option);
        return;
      }
      case 'Escape':
        if (!this.listOpen()) return;
        event.preventDefault();
        event.stopPropagation();
        this.listOpen.set(false);
        return;
    }
  }

  private restore(chosen: PatientChoice | null): void {
    this.text.setValue(chosen?.displayName ?? '', { emitEvent: false });
    this.showsChosen.set(chosen !== null);
  }
}

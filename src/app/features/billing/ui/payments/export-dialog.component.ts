import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { ApiProblem } from '../../../../core/http';
import { applyProblem, fieldId, firstMessage, SERVER_ERROR } from '../../../../shared/forms';
import { DateFieldComponent } from '../../../../shared/ui/date-field';
import { ExportFormat, ExportIdentity, ExportInput, exportMaxTo } from '../../data/payments.model';

export interface ExportDialogData {
  /** Période affichée (AAAA-MM-JJ) : *Du* et *Au* préremplis. */
  from: string;
  to: string;
  /** Demande refusée par l'API (422) : le dialogue est rouvert avec la saisie conservée. */
  previous?: ExportInput;
  /** Le 422 `VALIDATION_FAILED` de cette demande : ses erreurs s'affichent sous leurs champs. */
  problem?: ApiProblem;
}

/** Id du champ *Du* : focus initial du dialogue (fiche 37, Accessibilité). */
export const EXPORT_FROM_ID = fieldId('paymentsExport.from');
/** Id du champ *Au* : focus quand le dialogue est rouvert après un 422. */
export const EXPORT_TO_ID = fieldId('paymentsExport.to');

/**
 * *Au* : pas avant *Du*, et moins d'un an après (contrat : `to` OUT_OF_RANGE). Vérifié sur le groupe,
 * affiché sous *Au* (fiche 37 : « refusée dans le dialogue, sous Au »). Règle à tenir alignée sur
 * psymate-api, `PaymentJournalService.export` : `to` est refusé dès que
 * `!to.isBefore(from.plusYears(1))` (un an ou plus après `from`) ; `exportMaxTo` en est la traduction
 * (veille de `from.plusYears(1)`, le 29 février ramené au 28 comme `plusYears`). Le serveur reste
 * juge : un 422 rouvre ce dialogue avec son erreur (PaymentsPage).
 */
function rangeValidator(group: AbstractControl): ValidationErrors | null {
  const from = group.get('from')?.value as string | null;
  const to = group.get('to')?.value as string | null;
  if (!from || !to) return null;
  if (to < from) return { toBeforeFrom: true };
  const max = exportMaxTo(from);
  return max && to > max ? { overOneYear: true } : null;
}

/**
 * Dialogue « Exporter le journal » (fiche 37, Structure 5 ; maquette facturation/05, cadre 2) : *Du*
 * et *Au* (période affichée), *Format* (Tableur (CSV), PDF), *Identité des patients* (deux cartes à
 * choix unique : « Numéro de facture seulement », présélectionné, ou « Nom complet », chacune avec sa
 * description lue). « Exporter » ferme le dialogue et rend la demande à la page, qui télécharge le
 * fichier. Une période de plus d'un an est refusée sous *Au*, sans appel.
 */
@Component({
  selector: 'pm-export-dialog',
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, DateFieldComponent],
  templateUrl: './export-dialog.component.html',
  styleUrl: './export-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportDialogComponent {
  protected readonly data = inject<ExportDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ExportDialogComponent, ExportInput>>(MatDialogRef);

  protected readonly id = (name: string) => fieldId(`paymentsExport.${name}`);
  protected readonly fromId = EXPORT_FROM_ID;

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      from: [this.data.previous?.from ?? (this.data.from as string | null), Validators.required],
      to: [this.data.previous?.to ?? (this.data.to as string | null), Validators.required],
      format: this.data.previous?.format ?? ('csv' as ExportFormat),
      identity: this.data.previous?.identity ?? ('document_number' as ExportIdentity),
    },
    { validators: rangeValidator },
  );
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  private readonly events = toSignal(this.form.events, { initialValue: null });

  protected readonly format = computed(() => this.value().format);
  protected readonly identity = computed(() => this.value().identity);
  /** Borne du calendrier de *Au* : la veille du même jour, un an plus tard. */
  protected readonly maxTo = computed(() => {
    const from = this.value().from;
    return from ? exportMaxTo(from) : null;
  });

  protected readonly title = $localize`:Titre du dialogue d'export du journal (fiche 37)@@billing.payments.export.title:Exporter le journal`;
  protected readonly closeLabel = $localize`:Croix de fermeture du dialogue d'export du journal@@billing.payments.export.close:Fermer`;

  constructor() {
    // Les erreurs du 422 sont posées après la liaison des champs (qui revalide chaque contrôle) ;
    // une erreur sans champ du formulaire s'affiche sous *Au* (fiche 37).
    const problem = this.data.problem;
    if (problem) afterNextRender(() => this.showProblem(problem));
  }

  private showProblem(problem: ApiProblem): void {
    const { unmatched } = applyProblem(this.form, problem);
    const to = this.form.controls.to;
    if (unmatched.length > 0 || (problem.errors ?? []).length === 0) {
      to.setErrors({ ...(to.errors ?? {}), [SERVER_ERROR]: unmatched[0]?.message || this.refused });
      to.markAsTouched();
    }
  }

  private readonly refused = $localize`:Erreur sous Au, export refusé par le serveur sans détail (proposé)@@billing.payments.export.error.refused:Cette période ne peut pas être exportée. Vérifiez les dates.`;

  protected chooseFormat(format: ExportFormat): void {
    this.form.controls.format.setValue(format);
  }

  protected fromInvalid(): boolean {
    this.events();
    const control = this.form.controls.from;
    return control.invalid && (control.touched || control.dirty);
  }

  /** *Au* en erreur : son propre champ, ou l'intervalle (avant *Du*, plus d'un an). */
  protected toInvalid(): boolean {
    this.events();
    const control = this.form.controls.to;
    const touched = control.touched || control.dirty || this.form.controls.from.dirty;
    return touched && (control.invalid || this.rangeError() !== null);
  }

  protected fromMessage(): string | null {
    this.events();
    const errors = this.form.controls.from.errors;
    return errors ? firstMessage(errors) : null;
  }

  protected toMessage(): string | null {
    this.events();
    const errors = this.form.controls.to.errors;
    if (errors) return firstMessage(errors);
    return this.rangeError();
  }

  private rangeError(): string | null {
    const errors = this.form.errors;
    if (errors?.['toBeforeFrom']) {
      return $localize`:Erreur sous Au, fin avant le début (proposé)@@billing.payments.export.error.order:La date de fin précède la date de début.`;
    }
    if (errors?.['overOneYear']) {
      return $localize`:Erreur sous Au, période de plus d'un an (fiche 37)@@billing.payments.export.error.year:Un an au plus par export : choisissez une date de fin plus proche.`;
    }
    return null;
  }

  protected cancel(): void {
    this.ref.close();
  }

  protected confirm(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    if (!raw.from || !raw.to) return;
    this.ref.close({ from: raw.from, to: raw.to, format: raw.format, identity: raw.identity });
  }
}

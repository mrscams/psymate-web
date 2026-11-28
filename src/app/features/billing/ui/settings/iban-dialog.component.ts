import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { ApiProblem } from '../../../../core/http';
import {
  applyProblem,
  fieldId,
  FieldErrorsComponent,
  SERVER_ERROR,
} from '../../../../shared/forms';
import { BillingSettingsStore } from '../../data/billing-settings.store';
import { SETTINGS_MESSAGES } from './settings-labels';

export interface IbanDialogData {
  /** Un IBAN est enregistré : « Retirer l'IBAN » est proposé. */
  hasIban: boolean;
}

/** Ce que le dialogue a fait : enregistré, retiré, ou rien (fermé). */
export type IbanDialogResult = 'saved' | 'removed';

/**
 * Dialogue « Modifier l'IBAN » (fiche 39, Interactions ; maquette 07, cadres 5 et 6) : le nouvel
 * IBAN et le mot de passe du compte, comme les réglages de sécurité (fiche 18). PUT ou DELETE
 * /api/me/billing-settings/iban, puis relecture des réglages (seul `ibanLast4` revient : l'IBAN
 * n'est jamais affiché en clair). Refus : IBAN_INVALID sous l'IBAN, PASSWORD_INVALID sous le mot de
 * passe, TOO_MANY_ATTEMPTS (429) dans le dialogue.
 */
@Component({
  selector: 'pm-iban-dialog',
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule, FieldErrorsComponent],
  templateUrl: './iban-dialog.component.html',
  styleUrl: './iban-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IbanDialogComponent {
  private readonly store = inject(BillingSettingsStore);
  private readonly ref = inject<MatDialogRef<IbanDialogComponent, IbanDialogResult>>(MatDialogRef);
  protected readonly data = inject<IbanDialogData>(MAT_DIALOG_DATA);

  protected readonly id = (name: string) => fieldId(`iban.${name}`);
  protected readonly closeLabel = $localize`:Croix de fermeture du dialogue de l'IBAN@@billing.settings.iban.close:Fermer`;

  protected readonly form = inject(NonNullableFormBuilder).group({
    iban: ['', [Validators.required, Validators.maxLength(50)]],
    currentPassword: ['', [Validators.required, Validators.maxLength(200)]],
  });

  protected readonly busy = signal(false);
  protected readonly problem = signal<ApiProblem | null>(null);
  protected readonly message = computed(() => dialogMessage(this.problem()));

  protected invalid(control: AbstractControl): boolean {
    return control.invalid && (control.touched || control.dirty);
  }

  protected close(): void {
    this.ref.close();
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { iban, currentPassword } = this.form.getRawValue();
    await this.run(() => this.store.saveIban(iban.trim(), currentPassword), 'saved');
  }

  /** DELETE : seul le mot de passe est demandé. */
  protected async remove(): Promise<void> {
    if (this.busy()) return;
    const password = this.form.controls.currentPassword;
    if (password.invalid) {
      password.markAsTouched();
      return;
    }
    await this.run(() => this.store.removeIban(password.value), 'removed');
  }

  private async run(
    write: () => Promise<ApiProblem | null>,
    result: IbanDialogResult,
  ): Promise<void> {
    this.busy.set(true);
    this.problem.set(null);
    const problem = await write();
    this.busy.set(false);
    if (!problem) {
      this.ref.close(result);
      return;
    }
    if (problem.status === 403 && problem.code === 'PASSWORD_INVALID') {
      markServer(this.form.controls.currentPassword, SETTINGS_MESSAGES.passwordInvalid);
      return;
    }
    if (problem.status === 422 && problem.errors?.length) {
      const errors = problem.errors.map((error) =>
        error.code === 'IBAN_INVALID'
          ? { ...error, message: SETTINGS_MESSAGES.ibanInvalid }
          : error,
      );
      const { unmatched } = applyProblem(this.form, { ...problem, errors });
      if (unmatched.length === 0) return;
    }
    this.problem.set(problem);
  }
}

function markServer(control: AbstractControl, message: string): void {
  control.setErrors({ ...(control.errors ?? {}), [SERVER_ERROR]: message });
  control.markAsTouched();
}

/** Message dans le dialogue : trop d'essais (429), sinon indisponibilité. */
function dialogMessage(problem: ApiProblem | null): string | null {
  if (!problem) return null;
  if (problem.status === 429) {
    const minutes = Math.max(1, Math.ceil((problem.retryAfterSeconds ?? 60) / 60));
    return $localize`:Trop de mots de passe faux pour l'IBAN (429 TOO_MANY_ATTEMPTS)@@billing.settings.iban.tooMany:Trop d'essais du mot de passe. Réessayez dans ${minutes}:minutes: min.`;
  }
  return SETTINGS_MESSAGES.unavailable;
}

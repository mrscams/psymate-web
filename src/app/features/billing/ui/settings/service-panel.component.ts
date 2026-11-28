import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  LOCALE_ID,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';

import { ApiProblem } from '../../../../core/http';
import {
  applyProblem,
  fieldId,
  FieldErrorsComponent,
  PmValidators,
} from '../../../../shared/forms';
import { ConfirmDialogService, SidePanelComponent } from '../../../../shared/ui';
import {
  BillingService,
  BillingServicePatch,
  SETTINGS_LIMITS,
} from '../../data/billing-settings.model';
import { BillingSettingsStore } from '../../data/billing-settings.store';
import { amountInput, parseAmount } from '../../data/money';
import { SETTINGS_MESSAGES } from './settings-labels';

export interface ServicePanelData {
  /** null : ajouter une prestation. */
  service: BillingService | null;
}

/**
 * Panneau « Ajouter / Modifier la prestation » (fiche 39, Structure 10 ; maquette 07) : enregistre
 * tout de suite (hors de la barre de la page), puis la liste est relue par le store. « Retirer »
 * demande confirmation ; la prestation par défaut ne se retire pas tant que d'autres restent
 * (409 SERVICE_IS_DEFAULT, message dans le panneau). Sa case « par défaut » ne se décoche pas : on
 * choisit une autre prestation par défaut (le contrat refuse `isDefault: false`).
 */
@Component({
  selector: 'pm-service-panel',
  imports: [ReactiveFormsModule, MatButtonModule, SidePanelComponent, FieldErrorsComponent],
  templateUrl: './service-panel.component.html',
  styleUrl: './settings-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServicePanelComponent {
  private readonly store = inject(BillingSettingsStore);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly locale = inject(LOCALE_ID);

  protected readonly service = inject<ServicePanelData>(DIALOG_DATA).service;
  protected readonly title = this.service
    ? $localize`:Titre du panneau de modification d'une prestation@@billing.settings.service.editTitle:Modifier la prestation`
    : $localize`:Titre du panneau d'ajout d'une prestation@@billing.settings.service.addTitle:Ajouter une prestation`;
  protected readonly limits = SETTINGS_LIMITS;
  protected readonly id = (name: string) => fieldId(`service.${name}`);

  protected readonly form = inject(NonNullableFormBuilder).group({
    label: [
      this.service?.label ?? '',
      [PmValidators.trimmedRequired, PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.serviceLabel)],
    ],
    durationMin: [this.service?.durationMin?.toString() ?? '', [durationShape]],
    price: [
      this.service ? amountInput(this.service.price, this.locale) : '',
      [Validators.required, priceShape],
    ],
    isDefault: [this.service?.isDefault ?? false],
  });

  protected readonly busy = signal(false);
  protected readonly problem = signal<ApiProblem | null>(null);
  /** La prestation par défaut : sa case reste cochée. */
  protected readonly lockedDefault = this.service?.isDefault ?? false;

  protected readonly message = computed(() => panelMessage(this.problem()));

  constructor() {
    if (this.lockedDefault) this.form.controls.isDefault.disable();
  }

  protected invalid(control: AbstractControl): boolean {
    return control.invalid && (control.touched || control.dirty);
  }

  protected cancel(): void {
    this.ref.close(false);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const label = raw.label.trim();
    const durationMin = raw.durationMin.trim() === '' ? null : Number(raw.durationMin.trim());
    const price = parseAmount(raw.price) ?? 0;
    this.busy.set(true);
    this.problem.set(null);
    let problem: ApiProblem | null;
    if (this.service) {
      const patch: BillingServicePatch = { label, durationMin, price };
      if (raw.isDefault && !this.service.isDefault) patch.isDefault = true;
      problem = await this.store.updateService(this.service.id, patch);
    } else {
      problem = await this.store.createService({
        label,
        durationMin,
        price,
        isDefault: raw.isDefault,
      });
    }
    this.busy.set(false);
    this.finish(problem);
  }

  protected async remove(): Promise<void> {
    if (!this.service || this.busy()) return;
    const confirmed = await this.confirmDialog.confirm({
      title: $localize`:Confirmation avant de retirer une prestation@@billing.settings.service.removeTitle:Retirer « ${this.service.label}:label: » ?`,
      description: $localize`:Explication de la confirmation de retrait d'une prestation@@billing.settings.service.removeBody:La prestation disparaît des listes de choix ; les factures qui l'emploient gardent leur désignation.`,
      confirmLabel: $localize`:Bouton de la confirmation de retrait d'une prestation@@billing.settings.service.removeConfirm:Retirer`,
      destructive: true,
    });
    if (!confirmed) return;
    this.busy.set(true);
    this.problem.set(null);
    const problem = await this.store.archiveService(this.service.id);
    this.busy.set(false);
    this.finish(problem);
  }

  private finish(problem: ApiProblem | null): void {
    if (!problem) {
      this.ref.close(true);
      return;
    }
    this.problem.set(problem);
    if (problem.status === 422 && problem.errors?.length) {
      const { applied } = applyProblem(this.form, problem);
      if (applied.length > 0) this.problem.set(null);
    }
  }
}

/** Durée facultative : un entier de minutes (le serveur vérifie la plage 1 à 600). */
function durationShape(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  return value === '' || /^\d+$/.test(value) ? null : { pattern: true };
}

/** Tarif : un montant lisible et supérieur à zéro (« 60,00 »). */
function priceShape(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '').trim();
  if (value === '') return null;
  const cents = parseAmount(value);
  return cents !== null && cents > 0 ? null : { pattern: true };
}

/** Message dans le panneau : refus sans champ (limite, prestation par défaut) ou indisponibilité. */
function panelMessage(problem: ApiProblem | null): string | null {
  if (!problem) return null;
  switch (problem.code) {
    case 'SERVICE_IS_DEFAULT':
      return $localize`:Refus de retirer la prestation par défaut (409 SERVICE_IS_DEFAULT)@@billing.settings.service.isDefault:C'est la prestation par défaut : choisissez d'abord une autre prestation par défaut.`;
    case 'SERVICE_LIMIT_REACHED':
      return $localize`:Refus d'ajouter une prestation au-delà de 50 (422 SERVICE_LIMIT_REACHED)@@billing.settings.service.limit:Vous avez déjà 50 prestations : retirez-en une avant d'en ajouter.`;
    case 'VALIDATION_FAILED':
      return (
        problem.errors?.map((error) => error.message).join(' ') || SETTINGS_MESSAGES.unavailable
      );
    default:
      return SETTINGS_MESSAGES.unavailable;
  }
}

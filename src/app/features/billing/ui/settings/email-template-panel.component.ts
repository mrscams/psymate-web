import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';

import { fieldId, FieldErrorsComponent, PmValidators } from '../../../../shared/forms';
import { SidePanelComponent } from '../../../../shared/ui';
import { EmailTemplate, SETTINGS_LIMITS } from '../../data/billing-settings.model';
import { EMAIL_VARIABLES } from './settings-labels';

export interface EmailTemplatePanelData {
  title: string;
  template: EmailTemplate;
}

/**
 * Panneau d'un modèle d'e-mail (fiche 39, Structure 7 ; maquette 07, cadre « Modèle d'e-mail ») :
 * Objet, Message, variables. Il n'enregistre rien : « Enregistrer » rend le modèle à la page, qui le
 * porte dans sa barre d'enregistrement (le contrat range les modèles dans PUT
 * /api/me/billing-settings).
 */
@Component({
  selector: 'pm-email-template-panel',
  imports: [ReactiveFormsModule, MatButtonModule, SidePanelComponent, FieldErrorsComponent],
  template: `
    <pm-side-panel [title]="data.title">
      <form
        id="pm-email-template-form"
        class="body"
        [formGroup]="form"
        (ngSubmit)="submit()"
        novalidate
      >
        <div>
          <div class="mf" data-focus-ring="container" [class.err]="invalid(form.controls.subject)">
            <label
              [for]="id('subject')"
              i18n="Champ objet d'un modèle d'e-mail@@billing.settings.email.subject"
              >Objet</label
            >
            <input
              [id]="id('subject')"
              type="text"
              formControlName="subject"
              dir="auto"
              placeholder=" "
              [attr.maxlength]="limits.subject"
              [attr.aria-invalid]="invalid(form.controls.subject)"
              [attr.aria-describedby]="id('subject') + '-error'"
            />
          </div>
          <pm-field-errors [control]="form.controls.subject" [id]="id('subject') + '-error'" />
        </div>
        <div>
          <div
            class="mf area"
            data-focus-ring="container"
            [class.err]="invalid(form.controls.body)"
          >
            <label
              [for]="id('body')"
              i18n="Champ message d'un modèle d'e-mail@@billing.settings.email.body"
              >Message</label
            >
            <textarea
              [id]="id('body')"
              rows="8"
              formControlName="body"
              dir="auto"
              placeholder=" "
              [attr.maxlength]="limits.body"
              [attr.aria-invalid]="invalid(form.controls.body)"
              [attr.aria-describedby]="id('body') + '-error'"
            ></textarea>
          </div>
          <pm-field-errors [control]="form.controls.body" [id]="id('body') + '-error'" />
        </div>
        <div>
          <p
            class="flabel"
            id="pm-email-variables"
            i18n="
              Titre de la liste des variables d'un modèle d'e-mail@@billing.settings.email.variables"
          >
            Variables
          </p>
          <ul class="vars" aria-labelledby="pm-email-variables">
            @for (variable of variables; track variable) {
              <li class="chip" dir="ltr">{{ variable }}</li>
            }
          </ul>
        </div>
      </form>
      <div pmPanelFooter class="actions">
        <button
          mat-stroked-button
          type="button"
          (click)="cancel()"
          i18n="Bouton annuler d'un panneau des réglages de facturation@@billing.settings.cancel"
        >
          Annuler
        </button>
        <button
          mat-flat-button
          type="submit"
          form="pm-email-template-form"
          i18n="Bouton enregistrer des réglages de facturation@@billing.settings.save"
        >
          Enregistrer
        </button>
      </div>
    </pm-side-panel>
  `,
  styleUrl: './settings-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmailTemplatePanelComponent {
  protected readonly data = inject<EmailTemplatePanelData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<EmailTemplate>>(DialogRef);

  protected readonly limits = SETTINGS_LIMITS;
  protected readonly variables = EMAIL_VARIABLES;
  protected readonly id = (name: string) => fieldId(`emailTemplate.${name}`);

  protected readonly form = inject(NonNullableFormBuilder).group({
    subject: [this.data.template.subject, [PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.subject)]],
    body: [this.data.template.body, [PmValidators.maxLengthTrimmed(SETTINGS_LIMITS.body)]],
  });

  protected invalid(control: AbstractControl): boolean {
    return control.invalid && (control.touched || control.dirty);
  }

  protected cancel(): void {
    this.ref.close();
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.ref.close(this.form.getRawValue());
  }
}

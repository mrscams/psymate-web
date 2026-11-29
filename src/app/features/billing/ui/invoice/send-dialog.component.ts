import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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

import { applyProblem, fieldId, firstMessage, SERVER_ERROR } from '../../../../shared/forms';
import { EmailTemplate, EmailTemplateKey } from '../../data/billing-settings.model';
import { Invoice } from '../../data/invoice-draft.model';
import { INVOICE_LIMITS, isCreditNote, SendInput } from '../../data/invoice.model';
import { WriteOutcome } from '../../data/invoice.store';
import { EMAIL_TEMPLATE_LABELS } from '../settings/settings-labels';

export interface SendDialogData {
  invoice: Invoice;
  /** Adresse de la fiche du patient ; null : « À » est vide et bloque l'envoi. */
  email: string | null;
  /** Modèles des réglages (« Envoi d'une facture », « Relance d'une facture en retard »). */
  templates: Record<EmailTemplateKey, EmailTemplate>;
  /** Modèle proposé : la relance pour une facture en retard. */
  template: EmailTemplateKey;
  send: (input: SendInput) => Promise<WriteOutcome>;
}

/** L'adresse à laquelle l'e-mail est parti (toast « Facture envoyée à … »). */
export interface SendDialogResult {
  to: string;
}

/** Objet sur une seule ligne (contrat : `subject` INVALID_VALUE sur un saut de ligne). */
function singleLine(control: AbstractControl): ValidationErrors | null {
  return /[\r\n]/.test(String(control.value ?? '')) ? { singleLine: true } : null;
}

/**
 * Dialogue « Envoyer la facture » (fiche 36, Structure 6 ; maquette 04, cadres 4 et 10), 560 px : À
 * (adresse de la fiche, modifiable, obligatoire), Objet et Message (modèle des réglages, modifiables ;
 * variables remplacées par le serveur), pièce jointe `{numéro}.pdf` en puce, mention de l'expéditeur.
 * Facture en retard : le choix du modèle est proposé, la relance d'abord. 422 par champ (« À » :
 * EMAIL_INVALID) ; plafond d'envois (429) ou envoi impossible : message dans le dialogue, rien dans
 * l'historique.
 */
@Component({
  selector: 'pm-send-dialog',
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule],
  templateUrl: './send-dialog.component.html',
  styleUrl: './send-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SendDialogComponent {
  protected readonly data = inject<SendDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<SendDialogComponent, SendDialogResult>>(MatDialogRef);

  protected readonly invoice = this.data.invoice;
  protected readonly credit = isCreditNote(this.invoice);
  protected readonly limits = INVOICE_LIMITS;
  protected readonly templateLabels = EMAIL_TEMPLATE_LABELS;
  protected readonly id = (name: string) => fieldId(`send.${name}`);
  /** Facture en retard : les deux modèles sont proposés (maquette 04, cadre 10). */
  protected readonly choice = this.invoice.overdue && !this.credit;
  protected readonly attachment = `${this.invoice.number ?? ''}.pdf`;

  protected readonly form = inject(NonNullableFormBuilder).group({
    template: this.data.template,
    to: [
      this.data.email ?? '',
      [Validators.required, Validators.email, Validators.maxLength(INVOICE_LIMITS.to)],
    ],
    subject: [
      this.data.templates[this.data.template].subject,
      [Validators.required, Validators.maxLength(INVOICE_LIMITS.subject), singleLine],
    ],
    body: [
      this.data.templates[this.data.template].body,
      [Validators.required, Validators.maxLength(INVOICE_LIMITS.body)],
    ],
  });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  private readonly events = toSignal(this.form.events, { initialValue: null });

  protected readonly template = computed(() => this.value().template);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly title = this.credit
    ? $localize`:Titre du dialogue d'envoi d'un avoir (proposé)@@billing.send.titleCredit:Envoyer l'avoir`
    : $localize`:Titre du dialogue d'envoi (fiche 36)@@billing.send.title:Envoyer la facture`;
  protected readonly closeLabel = $localize`:Croix de fermeture du dialogue d'envoi@@billing.send.close:Fermer`;

  /** Choisir l'autre modèle remplace l'objet et le message par ceux des réglages. */
  protected choose(key: EmailTemplateKey): void {
    if (this.form.controls.template.value === key) return;
    const template = this.data.templates[key];
    this.form.patchValue({ template: key, subject: template.subject, body: template.body });
  }

  protected invalid(control: AbstractControl): boolean {
    this.events();
    return control.invalid && (control.touched || control.dirty);
  }

  protected messageOf(control: AbstractControl): string | null {
    this.events();
    const errors = control.errors;
    if (!errors) return null;
    if (typeof errors[SERVER_ERROR] === 'string') return errors[SERVER_ERROR];
    if (control === this.form.controls.to && errors['required']) {
      return $localize`:Erreur sous À, adresse absente (proposé)@@billing.send.error.to:Indiquez l'adresse e-mail du destinataire.`;
    }
    if (errors['singleLine']) {
      return $localize`:Erreur sous l'objet d'un e-mail, saut de ligne (proposé)@@billing.send.error.subject:L'objet tient sur une seule ligne.`;
    }
    return firstMessage(errors);
  }

  protected cancel(): void {
    this.ref.close();
  }

  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const input: SendInput = {
      to: raw.to.trim(),
      subject: raw.subject.trim(),
      body: raw.body,
      template: raw.template,
    };
    this.busy.set(true);
    this.error.set(null);
    const outcome = await this.data.send(input);
    this.busy.set(false);
    if (outcome.ok) {
      this.ref.close({ to: input.to });
      return;
    }
    const { problem } = outcome;
    if (problem.code === 'VALIDATION_FAILED') {
      const { unmatched } = applyProblem(this.form, problem);
      if (unmatched.length > 0) this.error.set(unmatched[0].message || this.failed);
      return;
    }
    if (problem.code === 'ACCOUNT_NOT_APPROVED') {
      this.error.set(
        $localize`:Message du dialogue d'envoi, compte dont le dossier n'est pas encore validé (403 ACCOUNT_NOT_APPROVED, contrat 0.17.2)@@billing.send.error.notApproved:L'envoi par e-mail est ouvert une fois votre dossier professionnel validé. D'ici là, téléchargez le PDF. Rien n'a été envoyé.`,
      );
      return;
    }
    this.error.set(
      problem.code === 'TOO_MANY_EMAILS'
        ? $localize`:Message du dialogue d'envoi, plafond de 30 envois par heure atteint (429 TOO_MANY_EMAILS, proposé)@@billing.send.error.tooMany:Trop d'envois en une heure : réessayez plus tard. Rien n'a été envoyé.`
        : this.failed,
    );
  }

  private readonly failed = $localize`:Message du dialogue d'envoi, envoi impossible (503 EMAIL_NOT_SENT et autres, proposé)@@billing.send.error.failed:L'e-mail n'a pas pu être envoyé. Rien n'a été inscrit dans l'historique. Réessayez.`;
}

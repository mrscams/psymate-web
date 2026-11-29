import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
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

import { applyProblem, fieldId, firstMessage, SERVER_ERROR } from '../../../shared/forms';
import { SidePanelComponent } from '../../../shared/ui';
import { DateFieldComponent } from '../../../shared/ui/date-field';
import { Invoice, PaymentModeCode, today } from '../data/invoice-draft.model';
import { INVOICE_LIMITS, isCreditNote, PaymentInput, payableCap } from '../data/invoice.model';
import { WriteOutcome } from '../data/invoice.store';
import { amountInput, formatAmount, parseAmount } from '../data/money';
import { EDITOR_MESSAGES } from '../ui/editor/editor-labels';
import { modeName } from '../ui/invoice/invoice-labels';
import { ModeIconComponent } from '../ui/invoice/mode-icon.component';

export interface PaymentPanelData {
  /** La facture (ou l'avoir) telle qu'elle est affichée à l'ouverture. */
  invoice: Invoice;
  /** Modes proposés (réglages, plus « Autre » ; tous pour un remboursement). */
  modes: PaymentModeCode[];
  /** Mode choisi d'emblée. */
  mode: PaymentModeCode;
  locale: string;
  /** Écriture par le store de la page ; la facture est relue après le succès. */
  record: (input: PaymentInput) => Promise<WriteOutcome>;
}

/** Le panneau se ferme sur `recorded` après le succès ; sans résultat sinon. */
export type PaymentPanelResult = 'recorded';

/** Montant saisi : lisible et strictement positif ; le plafond est vérifié à part (message). */
function amountShape(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '');
  if (value.trim() === '') return { required: true };
  const cents = parseAmount(value.replace(/−/g, '-'));
  if (cents === null) return { amountFormat: true };
  return cents <= 0 ? { amountPositive: true } : null;
}

/**
 * Panneau « Enregistrer un paiement » (fiche 36, Structure 4 ; maquette 04, cadre 2), panneau latéral
 * partagé de 480 px : montant reçu prérempli avec le reste dû servi (au plus ce reste : refusé sur le
 * champ, sans appel), modes acceptés (groupe radio de puces, « Autre » toujours), date de réception
 * (aujourd'hui), référence et note facultatives, encart de conséquence relié au bouton de pied.
 * Sur un avoir dont le remboursement dû est positif, le même panneau enregistre un remboursement
 * (proposition de la fiche 36, confirmée par le contrat : `POST …/payments` sur l'avoir). L'encart
 * ne calcule rien (G Q69) : il compare la saisie au reste dû servi et dit le statut qui suivra. Les
 * refus du serveur se posent sur leur champ (422) ou dans le panneau (409, avec relecture).
 */
@Component({
  selector: 'pm-payment-panel',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    SidePanelComponent,
    DateFieldComponent,
    ModeIconComponent,
  ],
  templateUrl: './payment.panel.html',
  styleUrl: './payment.panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentPanel {
  protected readonly data = inject<PaymentPanelData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<PaymentPanelResult>>(DialogRef);

  protected readonly refund = isCreditNote(this.data.invoice);
  protected readonly limits = INVOICE_LIMITS;
  protected readonly today = today();
  protected readonly id = (name: string) => fieldId(`payment.${name}`);
  protected readonly modeName = modeName;

  /** Plafond : le reste dû servi (ou le remboursement dû) ; un 409 le remplace par celui du serveur. */
  protected readonly cap = signal(payableCap(this.data.invoice));

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group({
    amount: [
      amountInput(this.cap(), this.data.locale),
      [amountShape, (control: AbstractControl) => this.overCap(control)],
    ],
    mode: this.data.mode,
    receivedOn: this.fb.control<string | null>(this.today, [Validators.required]),
    reference: ['', [Validators.maxLength(INVOICE_LIMITS.reference)]],
    note: ['', [Validators.maxLength(INVOICE_LIMITS.note)]],
  });

  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  private readonly events = toSignal(this.form.events, { initialValue: null });

  protected readonly busy = signal(false);
  /** Refus du serveur affiché dans le panneau (409, échec sans réponse). */
  protected readonly message = signal<string | null>(null);
  /** 409 INVOICE_NOT_PAYABLE : plus rien à enregistrer, seul « Annuler » reste. */
  protected readonly blocked = signal(false);

  protected readonly title = this.refund
    ? $localize`:Titre du panneau de remboursement d'un avoir (proposé)@@billing.payment.titleRefund:Enregistrer un remboursement`
    : $localize`:Titre du panneau de paiement (fiche 36)@@billing.payment.title:Enregistrer un paiement`;

  /** « F-2026-0144 · Léa M. · reste dû 120,00 € » (le nom isolé pour l'arabe, Q77). */
  protected readonly subtitle = computed(() => {
    const number = this.data.invoice.number ?? '';
    const patient = `⁨${this.data.invoice.patient.displayName}⁩`;
    const amount = formatAmount(this.cap(), this.data.locale);
    return this.refund
      ? $localize`:Sous-titre du panneau de remboursement (proposé)@@billing.payment.subtitleRefund:${number}:number: · ${patient}:patient: · à rembourser ${amount}:amount:`
      : $localize`:Sous-titre du panneau de paiement (fiche 36)@@billing.payment.subtitle:${number}:number: · ${patient}:patient: · reste dû ${amount}:amount:`;
  });

  /** Montant saisi, en centimes, s'il est lisible et positif. */
  private readonly cents = computed(() => {
    const raw = this.value().amount ?? '';
    const cents = parseAmount(String(raw).replace(/−/g, '-'));
    return cents !== null && cents > 0 ? cents : null;
  });

  /** Encart de conséquence : `full` (le solde), `partial` (moins), null (saisie à corriger). */
  protected readonly outcome = computed<'full' | 'partial' | null>(() => {
    const cents = this.cents();
    if (cents === null || cents > this.cap()) return null;
    return cents === this.cap() ? 'full' : 'partial';
  });

  protected readonly referenceHint = computed(() => {
    switch (this.value().mode) {
      case 'cheque':
        return $localize`:Indication du champ référence, mode chèque (fiche 36)@@billing.payment.reference.cheque:Numéro du chèque`;
      case 'transfer':
        return $localize`:Indication du champ référence, mode virement (maquette 04)@@billing.payment.reference.transfer:Libellé du virement`;
      default:
        return '';
    }
  });

  /** Au-delà du reste dû servi : refusé sur le champ, sans appel réseau (fiche 36, critère 5). */
  private overCap(control: AbstractControl): ValidationErrors | null {
    const cents = parseAmount(String(control.value ?? '').replace(/−/g, '-'));
    return cents !== null && cents > this.cap() ? { overCap: true } : null;
  }

  protected invalid(control: AbstractControl): boolean {
    this.events();
    return control.invalid && (control.touched || control.dirty);
  }

  /** Message d'un champ : le serveur d'abord, puis les règles de forme du panneau. */
  protected messageOf(control: AbstractControl): string | null {
    this.events();
    const errors = control.errors;
    if (!errors) return null;
    if (typeof errors[SERVER_ERROR] === 'string') return errors[SERVER_ERROR];
    if (errors['amountFormat'] || (control === this.form.controls.amount && errors['required'])) {
      return $localize`:Erreur sous le montant d'un paiement, illisible (proposé)@@billing.payment.error.format:Indiquez un montant, par exemple 60,00.`;
    }
    if (errors['amountPositive']) {
      return $localize`:Erreur sous le montant d'un paiement nul ou négatif (proposé)@@billing.payment.error.positive:Indiquez un montant supérieur à zéro.`;
    }
    if (errors['overCap']) return this.capMessage();
    if (control === this.form.controls.receivedOn && errors['required']) {
      return EDITOR_MESSAGES.receivedOn;
    }
    return firstMessage(errors);
  }

  /** « Le reste dû est de 120,00 € » (fiche 36), ou le remboursement dû d'un avoir. */
  private capMessage(): string {
    const amount = formatAmount(this.cap(), this.data.locale);
    return this.refund
      ? $localize`:Erreur sous le montant d'un remboursement trop élevé (proposé)@@billing.payment.error.overRefund:Le montant à rembourser est de ${amount}:amount:`
      : $localize`:Erreur sous le montant d'un paiement supérieur au reste dû (fiche 36)@@billing.payment.error.over:Le reste dû est de ${amount}:amount:`;
  }

  protected cancel(): void {
    this.ref.close();
  }

  protected async submit(): Promise<void> {
    if (this.busy() || this.blocked()) return;
    const amount = this.form.controls.amount;
    const cents = this.cents();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue();
    const input: PaymentInput = {
      amount: cents ?? 0,
      mode: raw.mode,
      receivedOn: raw.receivedOn ?? this.today,
    };
    const reference = raw.reference.trim();
    const note = raw.note.trim();
    if (reference) input.reference = reference;
    if (note) input.note = note;

    this.busy.set(true);
    this.message.set(null);
    const outcome = await this.data.record(input);
    this.busy.set(false);
    if (outcome.ok) {
      this.ref.close('recorded');
      return;
    }
    const { problem } = outcome;
    switch (problem.code) {
      case 'VALIDATION_FAILED': {
        const { unmatched } = applyProblem(this.form, problem);
        if (unmatched.length > 0) this.message.set(unmatched[0].message || EDITOR_MESSAGES.failed);
        return;
      }
      case 'AMOUNT_EXCEEDS_BALANCE': {
        // Payée entre-temps : le reste dû du serveur devient le plafond ; la facture est relue.
        const served = problem.extra?.[this.refund ? 'refundDue' : 'balanceDue'];
        if (typeof served === 'number') this.cap.set(served);
        amount.updateValueAndValidity();
        if (!amount.errors) amount.setErrors({ [SERVER_ERROR]: this.capMessage() });
        amount.markAsTouched();
        return;
      }
      case 'INVOICE_NOT_PAYABLE':
        this.blocked.set(true);
        this.message.set(
          $localize`:Message du panneau de paiement, facture devenue non encaissable (409 INVOICE_NOT_PAYABLE, proposé)@@billing.payment.notPayable:Cette facture ne peut plus recevoir de paiement : elle a été relue.`,
        );
        return;
      default:
        this.message.set(EDITOR_MESSAGES.failed);
    }
  }
}

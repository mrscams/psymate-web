import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { ApiProblem } from '../../../../core/http';
import { formatLocale } from '../../../../core/i18n';
import { applyProblem, fieldId, firstMessage, SERVER_ERROR } from '../../../../shared/forms';
import { CREDIT_REASON_CODES, CreditReasonCode, Invoice } from '../../data/invoice-draft.model';
import {
  CreditNoteInput,
  CreditScope,
  creditableLines,
  INVOICE_LIMITS,
} from '../../data/invoice.model';
import { CreditOutcome } from '../../data/invoice.store';
import { formatAmount, formatSignedAmount } from '../../data/money';
import { EDITOR_MESSAGES } from '../editor/editor-labels';
import { CREDIT_REASON_LABELS, dayMonth, shortDay } from './invoice-labels';

export interface CreditNoteDialogData {
  invoice: Invoice;
  locale: string;
  /** `numbering.nextCreditNoteNumber` des réglages, relu à l'ouverture. */
  number: string;
  issue: (input: CreditNoteInput) => Promise<CreditOutcome>;
}

/** L'avoir émis, ou un refus que la page affiche (409, après relecture). */
export type CreditNoteDialogResult =
  { kind: 'issued'; creditNote: Invoice } | { kind: 'refused'; problem: ApiProblem };

/** Encart de conséquence, sans aucun calcul (G Q69) : seules des valeurs servies y figurent. */
interface Consequence {
  /** Montant de l'avoir, quand il est une valeur servie (total, ou la ligne seule sans TVA). */
  amount: string | null;
  /** Nombre de lignes annulées (portée `lines`). */
  count: number;
  /** La facture sera annulée (portée `full`). */
  voids: boolean;
  /** Reste dû servi avant l'avoir ; null : il baisse du montant de l'avoir (portée `lines`). */
  balanceFrom: string | null;
  /** Le reste dû reste à zéro (facture déjà soldée). */
  balanceStays: boolean;
  /** Dates des séances qui reviennent dans « À facturer ». */
  sessions: string[];
  /** À rembourser : le montant servi (`paid`), `unknown` (le montant de l'avoir), ou null. */
  refund: string | 'unknown' | null;
}

/**
 * Dialogue « Créer un avoir » (fiche 36, Structure 5 ; maquette 04, cadres 3 et 9), 560 px : phrase
 * d'explication, deux cartes à choix unique (toute la facture, certaines lignes : la liste des
 * lignes à cocher apparaît), motif (« Autre » révèle un texte), encart de conséquence relié au
 * bouton (numéro réservé, montant, reste dû, séances qui reviennent dans « À facturer », « … sont à
 * rembourser » sur fond warning-bg), « Émettre l'avoir » plein, pas rouge. L'encart ne calcule rien
 * (G Q69) : il ne montre que des montants servis (total de la facture, montant d'une ligne seule
 * hors TVA, payé), sinon il dit l'effet sans chiffre. 409 CREDIT_NOTE_NUMBER_CHANGED : le dialogue
 * affiche le nouveau numéro et redemande la confirmation.
 */
@Component({
  selector: 'pm-credit-note-dialog',
  imports: [ReactiveFormsModule, MatButtonModule, MatDialogModule],
  templateUrl: './credit-note-dialog.component.html',
  styleUrl: './credit-note-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreditNoteDialogComponent {
  protected readonly data = inject<CreditNoteDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<CreditNoteDialogComponent, CreditNoteDialogResult>>(MatDialogRef);

  protected readonly invoice = this.data.invoice;
  protected readonly reasons = CREDIT_REASON_CODES;
  protected readonly reasonLabels = CREDIT_REASON_LABELS;
  protected readonly limits = INVOICE_LIMITS;
  protected readonly id = (name: string) => fieldId(`credit.${name}`);

  /** Lignes encore à créditer, mises en forme (montants servis). */
  protected readonly lines = creditableLines(this.invoice).map((line) => ({
    line,
    date: shortDay(line.occurredOn, this.data.locale),
    amount: formatSignedAmount(line.amount, this.data.locale),
  }));
  /** Lignes de séance encore à créditer (cartes : « 4 séances », sinon « n lignes »). */
  protected readonly sessionCount = this.lines.filter((row) => row.line.sessionEntryId).length;
  /** Le total servi décrit « toute la facture » tant qu'aucun avoir n'a été émis. */
  protected readonly fullTotal =
    this.invoice.credited === 0 ? formatAmount(this.invoice.total, this.data.locale) : null;

  protected readonly form = inject(NonNullableFormBuilder).group({
    scope: 'full' as CreditScope,
    lineIds: [[] as string[]],
    reasonCode: 'session_cancelled' as CreditReasonCode,
    reasonText: [''],
  });
  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  private readonly events = toSignal(this.form.events, { initialValue: null });

  protected readonly number = signal(this.data.number);
  /** Le numéro a changé depuis l'ouverture (409) : la phrase le dit. */
  protected readonly changed = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly closeLabel = $localize`:Croix de fermeture du dialogue d'avoir@@billing.credit.close:Fermer`;
  /** « 0,00 € » : le reste dû d'une facture soldée ou annulée (fiche 36, maquette 04). */
  protected readonly zero = formatAmount(0, this.data.locale);

  protected readonly scope = computed(() => this.value().scope ?? 'full');
  protected readonly other = computed(() => this.value().reasonCode === 'other');
  protected readonly checked = computed(() => new Set(this.value().lineIds ?? []));

  protected readonly consequence = computed<Consequence | null>(() => {
    const invoice = this.invoice;
    const locale = this.data.locale;
    const money = (cents: number) => formatAmount(cents, locale);
    const full = this.scope() === 'full';
    const chosen = full
      ? this.lines.map((row) => row.line)
      : this.lines.filter((row) => this.checked().has(row.line.id)).map((row) => row.line);
    if (chosen.length === 0) return null;
    const settled = invoice.balanceDue === 0;
    let amount: string | null = null;
    if (full && invoice.credited === 0) amount = money(invoice.total);
    if (!full && chosen.length === 1 && invoice.vat === 0) amount = money(chosen[0].amount);
    // Ce que l'avoir dépasse du reste dû : pour un avoir total, le payé servi (L3.2) ; quand la
    // facture est déjà soldée, tout l'avoir (son montant, s'il est connu).
    let refund: Consequence['refund'] = null;
    if (invoice.paid > 0 && full && (invoice.balanceDue > 0 || invoice.credited === 0)) {
      refund = money(invoice.paid);
    } else if (settled) {
      refund = !full && amount ? amount : 'unknown';
    }
    return {
      amount,
      count: chosen.length,
      voids: full,
      balanceFrom: full && !settled ? money(invoice.balanceDue) : null,
      balanceStays: settled,
      sessions: chosen
        .filter((line) => line.sessionEntryId && line.occurredOn)
        .map((line) => dayMonth(line.occurredOn ?? '', locale)),
      refund,
    };
  });

  /** « 5 octobre, 12 octobre et 26 octobre ». */
  protected readonly sessionDates = computed(() => {
    const dates = this.consequence()?.sessions ?? [];
    return new Intl.ListFormat(formatLocale(this.data.locale), { type: 'conjunction' }).format(
      dates,
    );
  });

  protected isChecked(id: string): boolean {
    return this.checked().has(id);
  }

  protected toggle(id: string, event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    const ids = new Set(this.form.controls.lineIds.value);
    if (on) ids.add(id);
    else ids.delete(id);
    this.form.controls.lineIds.setValue(
      this.lines.map((row) => row.line.id).filter((lineId) => ids.has(lineId)),
    );
    this.form.controls.lineIds.markAsDirty();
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
    if (errors['noLine']) {
      return $localize`:Erreur sous les lignes d'un avoir partiel sans ligne cochée (proposé)@@billing.credit.error.noLine:Cochez au moins une ligne à annuler.`;
    }
    if (errors['reasonText']) {
      return $localize`:Erreur sous le motif libre d'un avoir vide (proposé)@@billing.credit.error.reasonText:Précisez le motif.`;
    }
    return firstMessage(errors);
  }

  protected cancel(): void {
    this.ref.close();
  }

  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    const raw = this.form.getRawValue();
    const text = raw.reasonText.trim();
    // Forme seulement : au moins une ligne cochée ; un texte avec « Autre », 300 caractères au plus.
    const lineIds = this.form.controls.lineIds;
    const reasonText = this.form.controls.reasonText;
    lineIds.setErrors(raw.scope === 'lines' && raw.lineIds.length === 0 ? { noLine: true } : null);
    if (raw.reasonCode === 'other' && !text) reasonText.setErrors({ reasonText: true });
    else if (text.length > INVOICE_LIMITS.reasonText) {
      reasonText.setErrors({
        maxlength: { requiredLength: INVOICE_LIMITS.reasonText, actualLength: text.length },
      });
    } else reasonText.setErrors(null);
    if (lineIds.invalid || reasonText.invalid) {
      lineIds.markAsTouched();
      reasonText.markAsTouched();
      return;
    }
    const input: CreditNoteInput = {
      scope: raw.scope,
      reasonCode: raw.reasonCode,
      expectedNumber: this.number(),
    };
    if (raw.scope === 'lines') input.lineIds = raw.lineIds;
    if (text) input.reasonText = text;

    this.busy.set(true);
    this.error.set(null);
    const outcome = await this.data.issue(input);
    this.busy.set(false);
    switch (outcome.kind) {
      case 'issued':
        this.ref.close({ kind: 'issued', creditNote: outcome.creditNote });
        return;
      case 'number-changed':
        this.number.set(outcome.nextNumber);
        this.changed.set(true);
        return;
      case 'refused': {
        const { problem } = outcome;
        if (problem.code === 'VALIDATION_FAILED') {
          const { unmatched } = applyProblem(this.form, problem);
          if (unmatched.length > 0) {
            this.error.set(unmatched[0].message || EDITOR_MESSAGES.failed);
          }
          return;
        }
        if (problem.status === 0 || problem.status >= 500 || problem.status === 429) {
          this.error.set(EDITOR_MESSAGES.failed);
          return;
        }
        this.ref.close({ kind: 'refused', problem });
      }
    }
  }
}

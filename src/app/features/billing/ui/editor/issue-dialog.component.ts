import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { ApiProblem } from '../../../../core/http';
import { Invoice } from '../../data/invoice-draft.model';
import { IssueOutcome } from '../../data/invoice-draft.store';
import { EDITOR_MESSAGES } from './editor-labels';

export interface IssueDialogData {
  /** Numéro réservé (`nextNumberPreview`). */
  number: string;
  /** « 22 novembre 2026 ». */
  date: string;
  /** « 120,00 € » (total de l'API). */
  total: string;
  recipient: string;
  /** E-mail du patient ; null : pas de case « Envoyer aussi par e-mail ». */
  email: string | null;
  /** Émission par le store ; le dialogue reste ouvert sur un changement de numéro. */
  issue: (expectedNumber: string) => Promise<IssueOutcome>;
}

/** Ce que le dialogue rend : la facture émise (et la case cochée), ou un refus à poser sur l'écran. */
export type IssueDialogResult =
  { kind: 'issued'; invoice: Invoice; send: boolean } | { kind: 'refused'; problem: ApiProblem };

/**
 * Dialogue « Émettre la facture ? » (fiche 35, Structure 4 ; maquette 03, cadre 2) : phrase avec le
 * numéro réservé, la date, le total et le destinataire ; avertissement « Une facture émise ne peut
 * plus être modifiée ni supprimée » ; case « Envoyer aussi par e-mail à … » (absente sans adresse) ;
 * « Annuler » (focus initial) et « Émettre ». 409 INVOICE_NUMBER_CHANGED : le dialogue reste ouvert,
 * affiche le nouveau numéro et redemande la confirmation. Un échec sans réponse utilisable (500
 * PDF_UNAVAILABLE, réseau) : message dans le dialogue, « Émettre » se retente. Tout autre refus
 * ferme le dialogue et revient à l'écran (bandeau des réglages, champ fautif).
 */
@Component({
  selector: 'pm-issue-dialog',
  imports: [MatButtonModule, MatDialogModule],
  templateUrl: './issue-dialog.component.html',
  styleUrl: './issue-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IssueDialogComponent {
  protected readonly data = inject<IssueDialogData>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<IssueDialogComponent, IssueDialogResult>>(MatDialogRef);

  protected readonly number = signal(this.data.number);
  /** Le numéro a changé depuis l'ouverture (409) : la phrase le dit. */
  protected readonly changed = signal(false);
  protected readonly send = signal(this.data.email !== null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly closeLabel = $localize`:Croix de fermeture du dialogue d'émission@@billing.editor.issue.close:Fermer`;
  protected readonly sendLabel = computed(
    () =>
      $localize`:Case du dialogue d'émission (maquette 03)@@billing.editor.issue.send:Envoyer aussi par e-mail à ${this.data.email ?? ''}:email:`,
  );

  protected toggleSend(event: Event): void {
    this.send.set((event.target as HTMLInputElement).checked);
  }

  protected cancel(): void {
    this.ref.close();
  }

  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const outcome = await this.data.issue(this.number());
    this.busy.set(false);
    switch (outcome.kind) {
      case 'issued':
        this.ref.close({ kind: 'issued', invoice: outcome.invoice, send: this.send() });
        return;
      case 'number-changed':
        this.number.set(outcome.nextNumber);
        this.changed.set(true);
        return;
      case 'refused': {
        const { problem } = outcome;
        if (problem.status === 0 || problem.status >= 500 || problem.status === 429) {
          this.error.set(EDITOR_MESSAGES.failed);
          return;
        }
        this.ref.close({ kind: 'refused', problem });
      }
    }
  }
}

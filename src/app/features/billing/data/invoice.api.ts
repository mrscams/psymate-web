import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  CreateCreditNoteRequestReasonCodeEnum,
  CreateCreditNoteRequestScopeEnum,
  FacturationFacturesService,
  PatientsService,
  SendInvoiceRequestTemplateEnum,
} from '../../../api';
import { Invoice } from './invoice-draft.model';
import { toInvoice } from './invoice-draft.api';
import { CreditNoteInput, SendInput } from './invoice.model';
import { fileNameOf, InvoiceFile } from './invoices.api';

/**
 * Service de données d'une facture émise ou d'un avoir (fiche 36, contrat 0.17.0) : lecture par
 * numéro, PDF (le document rangé, ou la facture acquittée), duplication, avoir, envoi par e-mail,
 * adresse e-mail du patient (champ « À »). Montants en centimes, tels quels.
 */
@Injectable({ providedIn: 'root' })
export class InvoiceApi {
  private readonly invoices = inject(FacturationFacturesService);
  private readonly patients = inject(PatientsService);

  /** GET /api/invoices/by-number/{number} : facture ou avoir émis (404 INVOICE_NOT_FOUND). */
  async byNumber(number: string): Promise<Invoice> {
    return toInvoice(await firstValueFrom(this.invoices.getInvoiceByNumber(number)));
  }

  /**
   * GET …/pdf en blob (erreurs en ApiProblem) : le fichier rangé à l'émission ({numéro}.pdf), ou
   * la facture acquittée ({numéro}-acquittee.pdf ; 409 INVOICE_NOT_PAID si elle n'est pas payée).
   */
  async pdf(id: string, receipted = false): Promise<InvoiceFile> {
    const response = await firstValueFrom(
      this.invoices.invoicePdf(id, receipted ? 'receipted' : undefined, 'response', false, {
        httpHeaderAccept: 'application/pdf',
      }),
    );
    return {
      blob: response.body ?? new Blob(),
      fileName: fileNameOf(response.headers.get('Content-Disposition')) ?? 'facture.pdf',
    };
  }

  /** POST …/duplicate : 201, un brouillon (mêmes lignes, sans leurs séances) ; son identifiant. */
  async duplicate(id: string): Promise<string> {
    return (await firstValueFrom(this.invoices.duplicateInvoice(id))).id ?? '';
  }

  /** POST …/credit-notes : 201, l'avoir complet (`refundDue` compris). */
  async creditNote(id: string, input: CreditNoteInput): Promise<Invoice> {
    const body = {
      scope: input.scope as CreateCreditNoteRequestScopeEnum,
      reasonCode: input.reasonCode as CreateCreditNoteRequestReasonCodeEnum,
      expectedNumber: input.expectedNumber,
      ...(input.scope === 'lines' ? { lineIds: input.lineIds ?? [] } : {}),
      ...(input.reasonText ? { reasonText: input.reasonText } : {}),
    };
    return toInvoice(await firstValueFrom(this.invoices.createCreditNote(id, body)));
  }

  /** POST …/send : 202 sans corps ; l'envoi réussi est inscrit dans l'historique. */
  async send(id: string, input: SendInput): Promise<void> {
    await firstValueFrom(
      this.invoices.sendInvoice(id, {
        to: input.to,
        subject: input.subject,
        body: input.body,
        template: input.template as SendInvoiceRequestTemplateEnum,
      }),
    );
  }

  /** Adresse e-mail de la fiche du patient (« À » du dialogue d'envoi) ; null sans adresse. */
  async patientEmail(patientId: string): Promise<string | null> {
    const patient = await firstValueFrom(this.patients.getPatient(patientId));
    return patient.email?.trim() || null;
  }
}

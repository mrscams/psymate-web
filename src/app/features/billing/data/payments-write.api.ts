import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { FacturationPaiementsService, RecordPaymentRequestModeEnum } from '../../../api';
import { InvoicePayment } from './invoice-draft.model';
import { toPayment } from './invoice-draft.api';
import { PaymentInput } from './invoice.model';
import { fileNameOf, InvoiceFile } from './invoices.api';

/**
 * Service de données des écritures de paiement (fiche 36, contrat 0.17.0) : enregistrer un paiement
 * (ou le remboursement d'un avoir), l'annuler, télécharger son reçu. Montants en centimes entiers.
 */
@Injectable({ providedIn: 'root' })
export class PaymentsWriteApi {
  private readonly payments = inject(FacturationPaiementsService);

  /** POST /api/invoices/{id}/payments : 201, le paiement (kind refund sur un avoir). */
  async record(invoiceId: string, input: PaymentInput): Promise<InvoicePayment> {
    const body = {
      amount: input.amount,
      mode: input.mode as RecordPaymentRequestModeEnum,
      receivedOn: input.receivedOn,
      ...(input.reference ? { reference: input.reference } : {}),
      ...(input.note ? { note: input.note } : {}),
    };
    return toPayment(await firstValueFrom(this.payments.recordPayment(invoiceId, body)));
  }

  /** POST /api/payments/{id}/cancel : 200, idempotent ; 409 PAYMENT_NOT_CANCELLABLE. */
  async cancel(paymentId: string): Promise<void> {
    await firstValueFrom(this.payments.cancelPayment(paymentId));
  }

  /** GET /api/payments/{id}/receipt : recu-{numéro}-{AAAA-MM-JJ}.pdf (aussi pour un paiement annulé). */
  async receipt(paymentId: string): Promise<InvoiceFile> {
    const response = await firstValueFrom(
      this.payments.paymentReceipt(paymentId, 'response', false, {
        httpHeaderAccept: 'application/pdf',
      }),
    );
    return {
      blob: response.body ?? new Blob(),
      fileName: fileNameOf(response.headers.get('Content-Disposition')) ?? 'recu.pdf',
    };
  }
}

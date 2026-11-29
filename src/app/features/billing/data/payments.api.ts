import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { FacturationPaiementsService, PaymentJournalItemDto, PaymentPageDto } from '../../../api';
import { fileNameOf, InvoiceFile } from './invoices.api';
import {
  ExportInput,
  JournalPayment,
  PaymentKind,
  PaymentPage,
  PaymentQuery,
  PaymentTotals,
} from './payments.model';

/**
 * Service de données du journal des encaissements (fiche 37, contrat 0.17.0) : GET /api/payments
 * (curseur, ordre du serveur gardé tel quel, `totals` de toute la période) et GET
 * /api/payments/export (fichier en téléchargement direct). L'annulation et le reçu d'un paiement
 * passent par PaymentsWriteApi (M15-18), sans doublon. Montants en centimes, tels quels.
 */
@Injectable({ providedIn: 'root' })
export class PaymentsApi {
  private readonly payments = inject(FacturationPaiementsService);

  /** Une page et les totaux de la période ; `limit` absent : 50 (défaut du serveur). */
  async list(query: PaymentQuery, cursor: string | null, limit?: number): Promise<PaymentPage> {
    const dto = await firstValueFrom(
      this.payments.listPayments(query.from, query.to, query.mode, cursor ?? undefined, limit),
    );
    return toPage(dto);
  }

  /**
   * GET …/export en blob, pour que les erreurs restent des ApiProblem : CSV (par défaut) ou PDF,
   * `encaissements-{from}-{to}.csv` ou `.pdf` ; aucun nom de patient sauf avec `full_name`.
   */
  async export(input: ExportInput): Promise<InvoiceFile> {
    const response = await firstValueFrom(
      this.payments.exportPayments(
        input.from,
        input.to,
        input.format,
        input.identity,
        'response',
        false,
        {
          httpHeaderAccept: input.format === 'pdf' ? 'application/pdf' : 'text/csv',
        },
      ),
    );
    return {
      blob: response.body ?? new Blob(),
      fileName:
        fileNameOf(response.headers.get('Content-Disposition')) ??
        `encaissements-${input.from}-${input.to}.${input.format}`,
    };
  }
}

function toPage(dto: PaymentPageDto): PaymentPage {
  const totals: PaymentTotals = {
    amount: dto.totals?.amount ?? 0,
    paymentCount: dto.totals?.paymentCount ?? 0,
    refundCount: dto.totals?.refundCount ?? 0,
    byMode: (dto.totals?.byMode ?? []).map((entry) => ({
      mode: entry.mode ?? 'other',
      amount: entry.amount ?? 0,
    })),
  };
  return { items: (dto.items ?? []).map(toPayment), nextCursor: dto.nextCursor ?? null, totals };
}

function toPayment(dto: PaymentJournalItemDto): JournalPayment {
  return {
    id: dto.id ?? '',
    invoiceId: dto.invoiceId ?? '',
    invoiceNumber: dto.invoiceNumber ?? '',
    kind: (dto.kind ?? 'payment') as PaymentKind,
    mode: dto.mode ?? 'other',
    amount: dto.amount ?? 0,
    receivedOn: dto.receivedOn ?? '',
    reference: dto.reference ?? null,
    note: dto.note ?? null,
    cancelledAt: dto.cancelledAt ?? null,
    patient: {
      id: dto.patient?.id ?? '',
      displayName: dto.patient?.displayName ?? '',
      archived: dto.patient?.archived ?? false,
    },
    partial: dto.partial ?? false,
  };
}

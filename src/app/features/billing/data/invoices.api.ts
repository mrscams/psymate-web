import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { FacturationFacturesService, InvoiceSummaryDto } from '../../../api';
import { CursorPage } from '../../../shared/util';
import { InvoiceKind, InvoiceQuery, InvoiceStatus, InvoiceSummary } from './invoices.model';

/** Un PDF reçu en pièce jointe, prêt à être enregistré par la page. */
export interface InvoiceFile {
  blob: Blob;
  fileName: string;
}

/**
 * Service de données de la liste des factures (fiche 33, contrat 0.17.0) : le seul fichier de cette
 * partie de la feature qui importe le client généré. GET /api/invoices (curseur, ordre du serveur
 * gardé tel quel), DELETE d'un brouillon, POST …/duplicate et GET …/pdf. Montants en centimes, tels
 * quels.
 */
@Injectable({ providedIn: 'root' })
export class InvoicesApi {
  private readonly invoices = inject(FacturationFacturesService);

  /** Une page ; `limit` absent : 50 (défaut du serveur). */
  async list(
    query: InvoiceQuery,
    cursor: string | null,
    limit?: number,
  ): Promise<CursorPage<InvoiceSummary>> {
    const dto = await firstValueFrom(
      this.invoices.listInvoices(
        query.status,
        query.overdue,
        query.kind,
        query.patientId,
        query.q,
        query.from,
        cursor ?? undefined,
        limit,
      ),
    );
    return { items: (dto.items ?? []).map(toSummary), nextCursor: dto.nextCursor ?? null };
  }

  /** DELETE : brouillon seulement (204) ; ses séances reviennent dans « À facturer ». */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.invoices.deleteInvoice(id));
  }

  /** POST …/duplicate : 201, un nouveau brouillon ; rend son identifiant. */
  async duplicate(id: string): Promise<string> {
    const dto = await firstValueFrom(this.invoices.duplicateInvoice(id));
    return dto.id ?? '';
  }

  /**
   * GET …/pdf en blob, pour que les erreurs restent des ApiProblem : brouillon avec filigrane
   * (facture-brouillon.pdf), document émis tel qu'il a été rangé ({numéro}.pdf).
   */
  async pdf(id: string): Promise<InvoiceFile> {
    const response = await firstValueFrom(
      this.invoices.invoicePdf(id, undefined, 'response', false, {
        httpHeaderAccept: 'application/pdf',
      }),
    );
    return {
      blob: response.body ?? new Blob(),
      fileName: fileNameOf(response.headers.get('Content-Disposition')) ?? 'facture.pdf',
    };
  }
}

/** `attachment; filename="F-2026-0001.pdf"` → le nom ; null sans en-tête lisible. */
export function fileNameOf(contentDisposition: string | null): string | null {
  if (!contentDisposition) return null;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);
  if (utf8) return decodeURIComponent(utf8[1].trim());
  const plain = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return plain ? plain[1].trim() : null;
}

function toSummary(dto: InvoiceSummaryDto): InvoiceSummary {
  return {
    id: dto.id ?? '',
    kind: (dto.kind ?? 'invoice') as InvoiceKind,
    number: dto.number ?? null,
    status: (dto.status ?? 'draft') as InvoiceStatus,
    overdue: dto.overdue ?? false,
    overdueDays: dto.overdueDays ?? null,
    patient: {
      id: dto.patient?.id ?? '',
      displayName: dto.patient?.displayName ?? '',
      archived: dto.patient?.archived ?? false,
    },
    issueDate: dto.issueDate ?? null,
    dueOn: dto.dueOn ?? null,
    subject: {
      sessionCount: dto.subject?.sessionCount ?? 0,
      firstOn: dto.subject?.firstOn ?? null,
      lastOn: dto.subject?.lastOn ?? null,
      label: dto.subject?.label ?? null,
    },
    total: dto.total ?? 0,
    balanceDue: dto.balanceDue ?? 0,
    lastPaymentMode: dto.lastPaymentMode ?? null,
    creditNoteNumber: dto.creditNoteNumber ?? null,
    cancelsNumber: dto.cancelsNumber ?? null,
  };
}

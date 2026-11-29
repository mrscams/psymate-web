import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { FacturationChiffresService } from '../../../api';
import { BillingSummary, PatientBilling, RateSource } from './billing-summary.model';

/**
 * Service de données des chiffres de la facturation (fiches 33 et 38, contrat 0.17.0) : le seul
 * fichier de cette partie de la feature qui importe le client généré. Valeurs en centimes, telles
 * quelles.
 */
@Injectable({ providedIn: 'root' })
export class BillingSummaryApi {
  private readonly figures = inject(FacturationChiffresService);

  /** GET /api/billing/summary. */
  async summary(): Promise<BillingSummary> {
    const dto = await firstValueFrom(this.figures.billingSummary());
    return {
      month: dto.month ?? '',
      collected: dto.collected ?? 0,
      paymentCount: dto.paymentCount ?? 0,
      outstanding: dto.outstanding ?? 0,
      outstandingCount: dto.outstandingCount ?? 0,
      overdue: dto.overdue ?? 0,
      overdueCount: dto.overdueCount ?? 0,
      oldestOverdueDays: dto.oldestOverdueDays ?? null,
      billableCount: dto.billableCount ?? 0,
      billableAmount: dto.billableAmount ?? 0,
      billableWithoutRate: dto.billableWithoutRate ?? 0,
    };
  }

  /** GET /api/patients/{id}/billing (patient archivé compris ; 404 PATIENT_NOT_FOUND). */
  async patient(id: string): Promise<PatientBilling> {
    const dto = await firstValueFrom(this.figures.patientBilling(id));
    return {
      patient: {
        id: dto.patient?.id ?? id,
        displayName: dto.patient?.displayName ?? '',
        archived: dto.patient?.archived ?? false,
      },
      balanceDue: dto.balanceDue ?? 0,
      dueInvoiceCount: dto.dueInvoiceCount ?? 0,
      nextDueOn: dto.nextDueOn ?? null,
      billableCount: dto.billableCount ?? 0,
      rate: dto.rate ?? null,
      rateSource: (dto.rateSource ?? 'none') as RateSource,
      recipient: {
        name: dto.recipient?.name ?? '',
        addressLines: dto.recipient?.addressLines ?? null,
      },
    };
  }
}

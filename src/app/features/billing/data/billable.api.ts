import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  BillableSessionDto,
  BillingPatientRefDto,
  FacturationFacturesService,
  FacturationSeancesAFacturerService,
} from '../../../api';
import {
  BillablePatient,
  BillableRateSource,
  BillableList,
  BillableSession,
  BillableSessionPatch,
  CreatedDraft,
  DismissedSession,
} from './billable.model';

/**
 * Service de données de « À facturer » (fiche 34, contrat 0.17.0) : le seul fichier de cette partie
 * de la feature qui importe le client généré. Séances à facturer et écartées, « ne pas facturer »
 * et son retour, tarif d'une séance, brouillon d'un patient et brouillons par lot. Montants en
 * centimes, tels quels ; aucun texte clinique n'est demandé ni lu (le contrat n'en sert pas).
 */
@Injectable({ providedIn: 'root' })
export class BillableApi {
  private readonly billable = inject(FacturationSeancesAFacturerService);
  private readonly invoices = inject(FacturationFacturesService);

  /** GET /api/billing/billable-sessions?until= : groupes par patient, ordre de l'API. */
  async list(until: string): Promise<BillableList> {
    const dto = await firstValueFrom(this.billable.listBillableSessions(until));
    return {
      groups: (dto.groups ?? []).map((group) => ({
        patient: toPatient(group.patient),
        rate: group.rate ?? null,
        rateSource: (group.rateSource ?? 'none') as BillableRateSource,
        openDraftCount: group.openDraftCount ?? 0,
        lastInvoice:
          group.lastInvoice?.number && group.lastInvoice.issueDate
            ? { number: group.lastInvoice.number, issueDate: group.lastInvoice.issueDate }
            : null,
        sessions: (group.sessions ?? []).map(toSession),
      })),
      dismissedCount: dto.dismissedCount ?? 0,
    };
  }

  /** GET …/dismissed : les séances écartées des 90 derniers jours, la plus récente d'abord. */
  async dismissed(): Promise<DismissedSession[]> {
    const dto = await firstValueFrom(this.billable.listDismissedSessions());
    return (dto.sessions ?? []).map((session) => ({
      ...toSession(session),
      patient: toPatient(session.patient),
    }));
  }

  /** POST …/{id}/dismiss : 204, idempotent. */
  async dismiss(sessionEntryId: string): Promise<void> {
    await firstValueFrom(this.billable.dismissBillableSession(sessionEntryId));
  }

  /** POST …/{id}/restore : 204, idempotent. */
  async restore(sessionEntryId: string): Promise<void> {
    await firstValueFrom(this.billable.restoreBillableSession(sessionEntryId));
  }

  /** PATCH …/{id} : tarif ou prestation de cette séance ; null rend le tarif calculé. */
  async update(sessionEntryId: string, patch: BillableSessionPatch): Promise<BillableSession> {
    return toSession(
      await firstValueFrom(this.billable.updateBillableSession(sessionEntryId, patch)),
    );
  }

  /** POST /api/invoices { patientId, sessionEntryIds } : 201, l'identifiant du brouillon. */
  async createDraft(patientId: string, sessionEntryIds: string[]): Promise<string> {
    const invoice = await firstValueFrom(
      this.invoices.createInvoice({ patientId, sessionEntryIds }),
    );
    return invoice.id ?? '';
  }

  /** POST /api/invoices/batch : un brouillon par patient, tout ou rien ; totaux servis. */
  async batch(sessionEntryIds: string[]): Promise<CreatedDraft[]> {
    const dto = await firstValueFrom(this.invoices.createInvoiceBatch({ sessionEntryIds }));
    return (dto.invoices ?? []).map((invoice) => ({
      id: invoice.id ?? '',
      patient: toPatient(invoice.patient),
      total: invoice.total ?? 0,
    }));
  }
}

function toPatient(dto: BillingPatientRefDto | undefined): BillablePatient {
  return {
    id: dto?.id ?? '',
    displayName: dto?.displayName ?? '',
    archived: dto?.archived ?? false,
  };
}

/** Séance à facturer ou écartée (deux énumérations de `rateSource` de même valeur). */
type SessionDto = Omit<BillableSessionDto, 'rateSource'> & { rateSource?: string };

function toSession(dto: SessionDto): BillableSession {
  return {
    sessionEntryId: dto.sessionEntryId ?? '',
    occurredOn: dto.occurredOn ?? '',
    modality: dto.modality ?? null,
    durationMin: dto.durationMin ?? null,
    serviceId: dto.serviceId ?? null,
    serviceLabel: dto.serviceLabel ?? null,
    amount: dto.amount ?? null,
    rateSource: (dto.rateSource ?? 'none') as BillableRateSource,
  };
}

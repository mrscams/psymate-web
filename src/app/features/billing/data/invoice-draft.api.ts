import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  BillingPaymentDto,
  FacturationFacturesService,
  FacturationProfilDuPatientService,
  FacturationSeancesAFacturerService,
  InvoiceAlreadyPaidRequestModeEnum,
  InvoiceDto,
  PatientsService,
  SendInvoiceRequestTemplateEnum,
  UpdateInvoiceRequest,
  UpdateInvoiceRequestDueTermEnum,
} from '../../../api';
import {
  AlreadyPaid,
  BillableSessionOption,
  CreditReasonCode,
  DraftPatch,
  DraftPatient,
  Invoice,
  InvoiceDueTerm,
  InvoicePayment,
  LineInput,
  PatientChoice,
} from './invoice-draft.model';
import { InvoiceKind, InvoiceStatus } from './invoices.model';

/** Patients proposés par la recherche de l'éditeur. */
export const PATIENT_SEARCH_LIMIT = 8;

/**
 * Service de données de l'éditeur d'une facture (fiche 35, contrat 0.17.0) : le seul fichier de
 * cette partie de la feature qui importe le client généré. Brouillon (POST, GET, PATCH, DELETE),
 * émission, envoi par e-mail, séances à facturer d'un patient, patient (fiche et profil de
 * facturation) et recherche de patients. Montants en centimes, tels quels.
 */
@Injectable({ providedIn: 'root' })
export class InvoiceDraftApi {
  private readonly invoices = inject(FacturationFacturesService);
  private readonly profiles = inject(FacturationProfilDuPatientService);
  private readonly billable = inject(FacturationSeancesAFacturerService);
  private readonly patients = inject(PatientsService);

  /** POST : 201, le brouillon complet (une ligne par séance, puis les lignes données). */
  async create(patientId: string, lines: LineInput[] = []): Promise<Invoice> {
    const body = lines.length > 0 ? { patientId, lines } : { patientId };
    return toInvoice(await firstValueFrom(this.invoices.createInvoice(body)));
  }

  async get(id: string): Promise<Invoice> {
    return toInvoice(await firstValueFrom(this.invoices.getInvoice(id)));
  }

  /** PATCH : fusion partielle ; `recipient: null` rend le destinataire par défaut. */
  async update(id: string, patch: DraftPatch): Promise<Invoice> {
    // Le contrat marque `recipient` non nullable alors que null y est documenté (L5.6) : le corps
    // est transmis tel quel.
    const body = {
      ...patch,
      ...(patch.dueTerm ? { dueTerm: patch.dueTerm as UpdateInvoiceRequestDueTermEnum } : {}),
    } as UpdateInvoiceRequest;
    return toInvoice(await firstValueFrom(this.invoices.updateInvoice(id, body)));
  }

  /** DELETE : 204 ; les séances du brouillon reviennent dans « À facturer ». */
  async remove(id: string): Promise<void> {
    await firstValueFrom(this.invoices.deleteInvoice(id));
  }

  /** POST …/issue : la facture émise ; 409 INVOICE_NUMBER_CHANGED porte `nextNumber`. */
  async issue(id: string, expectedNumber: string, alreadyPaid?: AlreadyPaid): Promise<Invoice> {
    const body = alreadyPaid
      ? {
          expectedNumber,
          alreadyPaid: {
            ...alreadyPaid,
            mode: alreadyPaid.mode as InvoiceAlreadyPaidRequestModeEnum,
          },
        }
      : { expectedNumber };
    return toInvoice(await firstValueFrom(this.invoices.issueInvoice(id, body)));
  }

  /** POST …/send avec le modèle « Envoi d'une facture » : 202. */
  async send(id: string, to: string, subject: string, body: string): Promise<void> {
    await firstValueFrom(
      this.invoices.sendInvoice(id, {
        to,
        subject,
        body,
        template: SendInvoiceRequestTemplateEnum.Invoice,
      }),
    );
  }

  /** Séances à facturer de ce patient (état pending seulement), par date. */
  async billableSessions(patientId: string): Promise<BillableSessionOption[]> {
    const dto = await firstValueFrom(this.billable.listBillableSessions(undefined, patientId));
    return (dto.groups ?? [])
      .filter((group) => (group.patient?.id ?? patientId) === patientId)
      .flatMap((group) => group.sessions ?? [])
      .map((session) => ({
        sessionEntryId: session.sessionEntryId ?? '',
        occurredOn: session.occurredOn ?? '',
        modality: session.modality ?? null,
        durationMin: session.durationMin ?? null,
        serviceId: session.serviceId ?? null,
        serviceLabel: session.serviceLabel ?? null,
        amount: session.amount ?? null,
      }));
  }

  /** Fiche du patient (nom, e-mail) et profil de facturation (adresse, tarif, tiers). */
  async patient(id: string): Promise<DraftPatient> {
    const [patient, profile] = await Promise.all([
      firstValueFrom(this.patients.getPatient(id)),
      firstValueFrom(this.profiles.getBillingProfile(id)),
    ]);
    return {
      id,
      displayName: patient.displayName ?? '',
      email: patient.email?.trim() || null,
      addressLines: profile.addressLines?.trim() || null,
      rate: profile.rate ?? null,
      thirdPartyName: profile.thirdPartyName?.trim() || null,
      thirdPartyAddress: profile.thirdPartyAddress?.trim() || null,
    };
  }

  /** `GET /api/patients?q=&archived=false` : patients actifs dont le nom correspond. */
  async searchPatients(query: string): Promise<PatientChoice[]> {
    const page = await firstValueFrom(
      this.patients.listPatients(
        query.trim() || undefined,
        false,
        undefined,
        'name',
        undefined,
        PATIENT_SEARCH_LIMIT,
      ),
    );
    return (page.items ?? [])
      .filter((item) => !item.archivedAt)
      .map((item) => ({ id: item.id ?? '', displayName: item.displayName ?? '' }));
  }
}

/** Un paiement ou un remboursement servi (BillingPaymentDto), montant en centimes. */
export function toPayment(payment: BillingPaymentDto): InvoicePayment {
  return {
    id: payment.id ?? '',
    kind: payment.kind === 'refund' ? 'refund' : 'payment',
    mode: payment.mode ?? 'other',
    amount: payment.amount ?? 0,
    receivedOn: payment.receivedOn ?? '',
    reference: payment.reference ?? null,
    note: payment.note ?? null,
    cancelledAt: payment.cancelledAt ?? null,
  };
}

export function toInvoice(dto: InvoiceDto): Invoice {
  const issuer = dto.issuer ?? {};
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
    issuer: {
      name: issuer.name ?? '',
      title: issuer.title ?? null,
      professionalNumber: issuer.professionalNumber ?? null,
      siret: issuer.siret ?? null,
      addressLines: issuer.addressLines ?? null,
      displayEmail: issuer.displayEmail ?? null,
      displayPhone: issuer.displayPhone ?? null,
      vatMention: issuer.vatMention ?? null,
      vatRateBp: issuer.vatRateBp ?? null,
      vatNumber: issuer.vatNumber ?? null,
      chequePayee: issuer.chequePayee ?? null,
      acceptedModes: [...(issuer.acceptedModes ?? [])],
      bankDetailsShown: issuer.bankDetailsShown ?? false,
    },
    recipient: {
      name: dto.recipient?.name ?? '',
      addressLines: dto.recipient?.addressLines ?? null,
      patientName: dto.recipient?.patientName ?? null,
    },
    lines: (dto.lines ?? []).map((line, index) => ({
      id: line.id ?? '',
      position: line.position ?? index + 1,
      occurredOn: line.occurredOn ?? null,
      serviceId: line.serviceId ?? null,
      label: line.label ?? '',
      quantity: line.quantity ?? 1,
      unitPrice: line.unitPrice ?? 0,
      amount: line.amount ?? 0,
      sessionEntryId: line.sessionEntryId ?? null,
      credited: line.credited ?? false,
    })),
    issueDate: dto.issueDate ?? '',
    dueTerm: (dto.dueTerm ?? 'on_receipt') as InvoiceDueTerm,
    dueOn: dto.dueOn ?? null,
    footerNote: dto.footerNote ?? null,
    subtotal: dto.subtotal ?? 0,
    vat: dto.vat ?? 0,
    total: dto.total ?? 0,
    paid: dto.paid ?? 0,
    balanceDue: dto.balanceDue ?? 0,
    credited: dto.credited ?? 0,
    refundDue: dto.refundDue ?? 0,
    nextNumberPreview: dto.nextNumberPreview ?? null,
    payments: (dto.payments ?? []).map(toPayment),
    creditNotes: (dto.creditNotes ?? []).map((note) => ({
      id: note.id ?? '',
      number: note.number ?? '',
      total: note.total ?? 0,
      issueDate: note.issueDate ?? '',
    })),
    cancels: dto.cancels?.number
      ? { id: dto.cancels.id ?? '', number: dto.cancels.number }
      : dto.cancelsNumber
        ? { id: '', number: dto.cancelsNumber }
        : null,
    reasonCode: (dto.reasonCode ?? null) as CreditReasonCode | null,
    reasonText: dto.reasonText ?? null,
    history: (dto.history ?? []).map((event) => ({
      kind: event.kind ?? '',
      at: event.at ?? '',
      detail: { ...(event.detail ?? {}) },
    })),
    updatedAt: dto.updatedAt ?? null,
  };
}

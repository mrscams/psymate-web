import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  BillingServiceDto,
  BillingSettingsDto,
  BillingSettingsRequest,
  BillingVatRequestRegimeEnum,
  BillingPaymentTermsRequestDueTermEnum,
  FacturationPrestationsService,
  FacturationReglagesService,
} from '../../../api';
import {
  BillingService,
  BillingServiceInput,
  BillingServicePatch,
  BillingSettings,
  BillingSettingsInput,
  DueTerm,
  EmailTemplate,
  MissingItem,
  VatRegime,
} from './billing-settings.model';

const MISSING: readonly MissingItem[] = ['siret', 'addressLines', 'service'];

/**
 * Service de données des réglages de facturation (fiche 39, contrat 0.17.0) : le seul fichier de
 * cette partie de la feature qui importe le client généré. Réglages (GET, PUT qui remplace tout),
 * IBAN (PUT et DELETE avec le mot de passe) et prestations (GET, POST, PATCH, DELETE). Montants en
 * centimes, tels quels.
 */
@Injectable({ providedIn: 'root' })
export class BillingSettingsApi {
  private readonly settings = inject(FacturationReglagesService);
  private readonly services = inject(FacturationPrestationsService);

  async load(): Promise<BillingSettings> {
    return toSettings(await firstValueFrom(this.settings.getBillingSettings()));
  }

  /** PUT : remplace tout et répond les réglages relus. */
  async save(input: BillingSettingsInput): Promise<BillingSettings> {
    return toSettings(await firstValueFrom(this.settings.putBillingSettings(toRequest(input))));
  }

  async saveIban(iban: string, currentPassword: string): Promise<void> {
    await firstValueFrom(this.settings.putIban({ iban, currentPassword }));
  }

  async removeIban(currentPassword: string): Promise<void> {
    await firstValueFrom(this.settings.deleteIban({ currentPassword }));
  }

  async listServices(): Promise<BillingService[]> {
    const dto = await firstValueFrom(this.services.listServices());
    return (dto.services ?? []).map(toService);
  }

  async createService(input: BillingServiceInput): Promise<BillingService> {
    const body = { label: input.label, price: input.price, isDefault: input.isDefault };
    const dto = await firstValueFrom(
      this.services.createService(
        input.durationMin === null ? body : { ...body, durationMin: input.durationMin },
      ),
    );
    return toService(dto);
  }

  /** PATCH en fusion partielle ; `durationMin: null` efface la durée. */
  async updateService(id: string, patch: BillingServicePatch): Promise<BillingService> {
    return toService(await firstValueFrom(this.services.updateService(id, patch)));
  }

  /** DELETE : retrait logique, idempotent. */
  async archiveService(id: string): Promise<void> {
    await firstValueFrom(this.services.archiveService(id));
  }
}

function toSettings(dto: BillingSettingsDto): BillingSettings {
  const template = (value?: { subject?: string; body?: string }): EmailTemplate => ({
    subject: value?.subject ?? '',
    body: value?.body ?? '',
  });
  return {
    identity: {
      name: dto.identity?.name ?? '',
      title: dto.identity?.title ?? null,
      professionalNumber: dto.identity?.professionalNumber ?? null,
    },
    siret: dto.siret ?? null,
    addressLines: dto.addressLines ?? null,
    displayEmail: dto.displayEmail ?? null,
    displayPhone: dto.displayPhone ?? null,
    vat: {
      regime: (dto.vat?.regime ?? 'health_exempt') as VatRegime,
      rateBp: dto.vat?.rateBp ?? null,
      vatNumber: dto.vat?.vatNumber ?? null,
      mention: dto.vat?.mention ?? null,
    },
    numbering: {
      invoicePrefix: dto.numbering?.invoicePrefix ?? '',
      creditNotePrefix: dto.numbering?.creditNotePrefix ?? '',
      nextInvoiceNumber: dto.numbering?.nextInvoiceNumber ?? null,
      nextCreditNoteNumber: dto.numbering?.nextCreditNoteNumber ?? null,
      locked: dto.numbering?.locked ?? false,
    },
    payment: {
      dueTerm: (dto.payment?.dueTerm ?? 'on_receipt') as DueTerm,
      chequePayee: dto.payment?.chequePayee ?? null,
      acceptedModes: [...(dto.payment?.acceptedModes ?? [])],
      showBankDetails: dto.payment?.showBankDetails ?? false,
      ibanLast4: dto.payment?.ibanLast4 ?? null,
    },
    footerNote: dto.footerNote ?? null,
    emailTemplates: {
      invoice: template(dto.emailTemplates?.invoice),
      reminder: template(dto.emailTemplates?.reminder),
    },
    missing: (dto.missing ?? []).filter((item): item is MissingItem =>
      (MISSING as readonly string[]).includes(item),
    ),
  };
}

function toRequest(input: BillingSettingsInput): BillingSettingsRequest {
  return {
    ...input,
    vat: { ...input.vat, regime: input.vat.regime as BillingVatRequestRegimeEnum },
    payment: {
      ...input.payment,
      dueTerm: input.payment.dueTerm as BillingPaymentTermsRequestDueTermEnum,
    },
  };
}

function toService(dto: BillingServiceDto): BillingService {
  return {
    id: dto.id ?? '',
    label: dto.label ?? '',
    durationMin: dto.durationMin ?? null,
    price: dto.price ?? 0,
    isDefault: dto.isDefault ?? false,
  };
}

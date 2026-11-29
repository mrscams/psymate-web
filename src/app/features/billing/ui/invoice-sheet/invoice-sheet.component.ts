import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { BillingSettings } from '../../data/billing-settings.model';
import {
  CreditReasonCode,
  Invoice,
  InvoiceDueTerm,
  InvoiceIssuer,
} from '../../data/invoice-draft.model';
import { lastCreditNote, receivedPayments } from '../../data/invoice.model';
import { formatSignedAmount } from '../../data/money';

/** La feuille est en français dans les trois langues (G Q70) : ses libellés ne se traduisent pas. */
const SHEET = 'fr';

/** Modes de règlement imprimés, dans l'ordre du contrat. */
const MODE_WORDS: Record<string, string> = {
  transfer: 'virement',
  cheque: 'chèque',
  cash: 'espèces',
  card: 'carte',
  other: 'autre moyen',
};
const MODE_ORDER = ['transfer', 'cheque', 'cash', 'card', 'other'];

/**
 * Motif imprimé sur un avoir (fiche 36, maquette 04 : libellés de la fiche ; « Autre » : le texte
 * seul). En français dans les trois langues, comme toute la feuille.
 */
const REASON_WORDS: Record<CreditReasonCode, string> = {
  session_cancelled: 'Séance annulée, facturée à tort',
  wrong_amount: 'Erreur de montant',
  wrong_recipient: 'Erreur de destinataire',
  other: 'Autre motif',
};

/** Une ligne de la feuille, déjà mise en forme. */
interface SheetLine {
  date: string;
  label: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

/** Une ligne de totaux : libellé, montant, ligne forte. */
interface SheetTotal {
  label: string;
  value: string;
  big: boolean;
}

/** Émetteur de la feuille sans brouillon (fiche 35 : `GET /api/me/billing-settings`). */
export function issuerFromSettings(settings: BillingSettings): InvoiceIssuer {
  return {
    name: settings.identity.name,
    title: settings.identity.title,
    professionalNumber: settings.identity.professionalNumber,
    siret: settings.siret,
    addressLines: settings.addressLines,
    displayEmail: settings.displayEmail,
    displayPhone: settings.displayPhone,
    vatMention: settings.vat.mention,
    vatRateBp: settings.vat.rateBp,
    vatNumber: settings.vat.vatNumber,
    chequePayee: settings.payment.chequePayee,
    acceptedModes: [...settings.payment.acceptedModes],
    bankDetailsShown: settings.payment.showBankDetails && Boolean(settings.payment.ibanLast4),
  };
}

/** « 22 novembre 2026 » (AAAA-MM-JJ lu en UTC pour ne jamais glisser d'un jour). */
function longDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(SHEET, { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}

/** « 12/11/2026 ». */
function shortDate(value: string | null): string {
  if (!value) return '';
  const [year, month, day] = value.slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

/** « 20 % » d'un taux en points de base. */
function rate(bp: number): string {
  return `${new Intl.NumberFormat(SHEET, { maximumFractionDigits: 2 }).format(bp / 100)} %`;
}

/**
 * La feuille d'une facture (fiche 35, Structure 3 ; maquette facturation/03, `.paper` de
 * facturation.css), dessinée en HTML par le web depuis la facture lue (G Q70, pas de route
 * d'aperçu) : en-tête du praticien, titre et numéro, destinataire (et « Pour : … » quand un tiers
 * paie), date et échéance, lignes, totaux, mention de TVA, modalités de règlement, mention de bas de
 * page, tampon « Brouillon », pied. Document français, de gauche à droite dans les trois langues
 * (`lang="fr" dir="ltr"`) et en clair dans les trois thèmes (tokens `--paper-*`). Tous les montants
 * sont ceux de l'API ; aucun n'est calculé ici (G Q69). Rien du dossier n'y figure : une ligne
 * porte une date et une désignation. Sans facture (éditeur vide), l'en-tête vient des réglages
 * (`issuer`), avec la date et l'échéance prévues ; destinataire et lignes restent vides, sans total.
 * Document émis (fiche 36, M15-18) : payée en partie, « Déjà réglé (mode, date) » et « Reste à
 * régler » ; payée, « Facture acquittée », « Réglée le », « Réglé par … le … » et tampon
 * « Acquittée » ; annulée, tampon « Annulée par AV-… » ; avoir, « Avoir », « Annule la facture »,
 * motif, prix de la ligne annulée, total négatif, « À rembourser », sans modalités de règlement.
 */
@Component({
  selector: 'pm-invoice-sheet',
  templateUrl: './invoice-sheet.component.html',
  styleUrl: './invoice-sheet.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoiceSheetComponent {
  /** La facture lue ; null sur l'éditeur vide. */
  readonly invoice = input<Invoice | null>(null);
  /** Sans facture : l'émetteur tiré des réglages. */
  readonly issuer = input<InvoiceIssuer | null>(null);
  /** Sans facture : date d'émission et échéance prévues. */
  readonly issueDate = input<string | null>(null);
  readonly dueTerm = input<InvoiceDueTerm | null>(null);

  protected readonly who = computed(() => this.invoice()?.issuer ?? this.issuer());

  protected readonly address = computed(() => joinLines(this.who()?.addressLines ?? null, ', '));

  /** « N° professionnel {numéro} », comme le PDF de l'API (L5.6) et l'aperçu des réglages. */
  protected readonly professionalNumber = computed(() => {
    const value = this.who()?.professionalNumber?.trim();
    return value ? `N° professionnel ${value}` : null;
  });

  /** SIRET groupé comme sur la maquette (« 000 000 000 00000 ») quand il compte 14 chiffres. */
  protected readonly siret = computed(() => {
    const value = this.who()?.siret?.trim();
    if (!value) return null;
    const digits = value.replace(/\s/g, '');
    const shown = /^\d{14}$/.test(digits)
      ? `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`
      : value;
    return `SIRET ${shown}`;
  });

  /** Régime assujetti : pas de mention, un taux ; HT, TVA et TTC. */
  protected readonly liable = computed(() => {
    const who = this.who();
    return Boolean(who && !who.vatMention && who.vatRateBp !== null);
  });

  /** Un avoir (fiche 36) : « Annule la facture », motif, ni échéance ni modalités de règlement. */
  protected readonly credit = computed(() => this.invoice()?.kind === 'credit_note');

  /** Facture payée (statut servi) : la facture acquittée (fiche 36, Structure 2). */
  protected readonly receipted = computed(() => {
    const invoice = this.invoice();
    return invoice?.kind === 'invoice' && invoice.status === 'paid';
  });

  protected readonly title = computed(() => {
    if (this.credit()) return 'Avoir';
    return this.receipted() ? 'Facture acquittée' : 'Facture';
  });

  protected readonly number = computed(() => {
    const number = this.invoice()?.number;
    return number ? `N° ${number}` : "N° attribué à l'émission";
  });

  protected readonly draft = computed(() => (this.invoice()?.status ?? 'draft') === 'draft');

  /** Tampon d'un document émis : « Acquittée » (payée), « Annulée par AV-… » (annulée). */
  protected readonly stamp = computed<{ kind: 'paid' | 'void'; text: string } | null>(() => {
    const invoice = this.invoice();
    if (!invoice || invoice.kind !== 'invoice') return null;
    if (invoice.status === 'paid') return { kind: 'paid', text: 'Acquittée' };
    if (invoice.status === 'void') {
      const number = lastCreditNote(invoice);
      return { kind: 'void', text: number ? `Annulée par ${number}` : 'Annulée' };
    }
    return null;
  });

  /** Motif d'un avoir : libellé du code puis texte ; pour « Autre », le texte seul. */
  protected readonly reason = computed(() => {
    const invoice = this.invoice();
    if (!invoice || !this.credit() || !invoice.reasonCode) return null;
    const text = invoice.reasonText?.trim();
    if (invoice.reasonCode === 'other') return text || REASON_WORDS.other;
    const label = REASON_WORDS[invoice.reasonCode];
    return text ? `${label} : ${text}` : label;
  });

  /** Paiements reçus qui valent, mis en forme (mode, date, montant servi). */
  private readonly received = computed(() => {
    const invoice = this.invoice();
    return invoice
      ? receivedPayments(invoice).map((payment) => ({
          mode: MODE_WORDS[payment.mode] ?? MODE_WORDS['other'],
          date: shortDate(payment.receivedOn),
          receivedOn: payment.receivedOn,
          amount: payment.amount,
        }))
      : [];
  });

  /**
   * Dates de l'en-tête : « Date » et « Échéance » ; facture acquittée : « Réglée le » (le dernier
   * paiement reçu, dans l'ordre du serveur) ; avoir : « Annule la facture » et son numéro.
   */
  protected readonly meta = computed<{ label: string; value: string; mono: boolean }[]>(() => {
    const invoice = this.invoice();
    const rows = [{ label: 'Date', value: this.date(), mono: false }];
    if (invoice && this.credit()) {
      rows.push({ label: 'Annule la facture', value: invoice.cancels?.number ?? '', mono: true });
    } else if (this.receipted()) {
      const last = this.received().at(-1);
      if (last) rows.push({ label: 'Réglée le', value: longDate(last.receivedOn), mono: false });
    } else {
      rows.push({ label: 'Échéance', value: this.due(), mono: false });
    }
    return rows;
  });

  protected readonly recipient = computed(() => {
    const recipient = this.invoice()?.recipient;
    if (!recipient?.name) return null;
    return {
      name: recipient.name,
      lines: (recipient.addressLines ?? '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      patientName: recipient.patientName,
    };
  });

  protected readonly date = computed(() => longDate(this.invoice()?.issueDate ?? this.issueDate()));

  /** « à réception » ; sinon la date d'échéance servie par l'API (aucun calcul ici). */
  protected readonly due = computed(() => {
    const invoice = this.invoice();
    const term = invoice?.dueTerm ?? this.dueTerm();
    if (term === 'on_receipt') return 'à réception';
    return invoice ? longDate(invoice.dueOn) : '';
  });

  /**
   * Lignes servies. Sur un avoir, le prix unitaire imprimé est celui de la ligne annulée (l'API sert
   * le prix opposé) et le montant celui de l'avoir, négatif, comme le PDF.
   */
  protected readonly lines = computed<SheetLine[]>(() =>
    (this.invoice()?.lines ?? []).map((line) => ({
      date: shortDate(line.occurredOn),
      label: line.label,
      quantity: String(line.quantity),
      unitPrice: formatSignedAmount(this.credit() ? -line.unitPrice : line.unitPrice, SHEET),
      amount: formatSignedAmount(line.amount, SHEET),
    })),
  );

  /**
   * Totaux servis. Payée en partie : « Déjà réglé (mode, date) » par paiement reçu, puis « Reste à
   * régler » (le reste dû de l'API) ; facture acquittée : « Réglé par … le … » par paiement ; avoir :
   * « À rembourser » quand le remboursement dû est positif. Aucun montant n'est calculé.
   */
  protected readonly totals = computed<SheetTotal[]>(() => {
    const invoice = this.invoice();
    if (!invoice || invoice.lines.length === 0) return [];
    const money = (cents: number) => formatSignedAmount(cents, SHEET);
    const bp = invoice.issuer.vatRateBp;
    const totals: SheetTotal[] = this.liable()
      ? [
          { label: 'Total HT', value: money(invoice.subtotal), big: true },
          { label: bp === null ? 'TVA' : `TVA ${rate(bp)}`, value: money(invoice.vat), big: false },
          { label: 'Total TTC', value: money(invoice.total), big: false },
        ]
      : [{ label: 'Total', value: money(invoice.total), big: true }];
    if (this.credit()) {
      if (invoice.refundDue > 0) {
        totals.push({ label: 'À rembourser', value: money(invoice.refundDue), big: false });
      }
    } else if (this.receipted()) {
      for (const payment of this.received()) {
        totals.push({
          label: `Réglé par ${payment.mode} le ${payment.date}`,
          value: money(payment.amount),
          big: false,
        });
      }
    } else if (invoice.status === 'partial' && this.received().length > 0) {
      for (const payment of this.received()) {
        totals.push({
          label: `Déjà réglé (${payment.mode}, ${payment.date})`,
          value: money(-payment.amount),
          big: false,
        });
      }
      totals.push({ label: 'Reste à régler', value: money(invoice.balanceDue), big: false });
    }
    return totals;
  });

  /** Mention de TVA, modalités de règlement, mention de bas de page. */
  protected readonly legal = computed(() => {
    const who = this.who();
    const paragraphs: string[] = [];
    if (!who) return paragraphs;
    if (who.vatMention) paragraphs.push(`${who.vatMention.replace(/\.$/, '')}.`);
    if (this.liable() && who.vatNumber)
      paragraphs.push(`N° de TVA intracommunautaire ${who.vatNumber}.`);
    // Ni avoir (L5.6 : ses modes de l'instantané ne s'impriment pas) ni facture acquittée (PDF).
    if (!this.credit() && !this.receipted()) {
      const modes = MODE_ORDER.filter((mode) => who.acceptedModes.includes(mode)).map(
        (mode) => MODE_WORDS[mode],
      );
      if (modes.length > 0) {
        const list = new Intl.ListFormat(SHEET, { type: 'disjunction' }).format(modes);
        const payee =
          who.acceptedModes.includes('cheque') && who.chequePayee?.trim()
            ? `, à l'ordre de ${who.chequePayee.trim()}`
            : '';
        paragraphs.push(`Règlement par ${list}${payee}.`);
      }
    }
    return paragraphs;
  });

  protected readonly footerNote = computed(() => this.invoice()?.footerNote?.trim() || null);

  protected readonly foot = computed(() => {
    const who = this.who();
    if (!who) return '';
    return [who.name, who.title, who.displayEmail, who.displayPhone]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' · ');
  });
}

function joinLines(value: string | null, separator: string): string {
  return (value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(separator);
}

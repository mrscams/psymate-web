import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { BillingSettingsApi } from './billing-settings.api';
import { BillingSettings } from './billing-settings.model';
import { Invoice } from './invoice-draft.model';
import { InvoiceApi } from './invoice.api';
import { CreditNoteInput, PaymentInput, SendInput } from './invoice.model';
import { InvoiceFile } from './invoices.api';
import { PaymentsWriteApi } from './payments-write.api';

/** Issue d'une écriture : faite (la facture est relue), ou le problème, que l'écran pose. */
export type WriteOutcome = { ok: true } | { ok: false; problem: ApiProblem };

/** Issue d'une demande d'avoir, telle que le dialogue la traite. */
export type CreditOutcome =
  | { kind: 'issued'; creditNote: Invoice }
  /** 409 CREDIT_NOTE_NUMBER_CHANGED : tout le reste est bon, le dialogue redemande avec ce numéro. */
  | { kind: 'number-changed'; nextNumber: string }
  | { kind: 'refused'; problem: ApiProblem };

interface InvoiceState {
  /** Numéro de l'URL (facture `F-…` ou avoir `AV-…`). */
  number: string | null;
  invoice: Loadable<Invoice>;
  /** Réglages : modes acceptés (paiement), modèles d'e-mail (envoi), numéro d'avoir (avoir). */
  settings: Loadable<BillingSettings>;
}

const initialState: InvoiceState = { number: null, invoice: idle(), settings: idle() };

/** Réponses qui disent que la facture a changé ailleurs : elle est relue (fiche 36, Interactions). */
const STALE = new Set([
  'AMOUNT_EXCEEDS_BALANCE',
  'INVOICE_NOT_PAYABLE',
  'INVOICE_VOID',
  'LINE_ALREADY_CREDITED',
  'INVOICE_NOT_PAID',
  'PAYMENT_NOT_FOUND',
  'PAYMENT_NOT_CANCELLABLE',
]);

/**
 * Une facture émise ou un avoir (fiche 36). Une instance par page. La facture est lue par son
 * numéro ; après chaque écriture (paiement, annulation d'un paiement, avoir, envoi) elle est relue :
 * rien n'est recalculé ici (G Q69), le reste dû, le statut, le payé et l'historique sont ceux de la
 * réponse. Un refus qui dit que la facture a changé entre-temps (409) la fait relire aussi.
 */
export const InvoiceStore = signalStore(
  withState(initialState),
  withComputed(({ invoice, settings }) => ({
    current: computed(() => invoice().data),
    currentSettings: computed(() => settings().data),
  })),
  withMethods(
    (
      store,
      api = inject(InvoiceApi),
      payments = inject(PaymentsWriteApi),
      settingsApi = inject(BillingSettingsApi),
    ) => {
      let ticket = 0;
      let settingsTicket = 0;
      /** Adresse de la fiche du patient, lue à la première ouverture de l'envoi. */
      let email: { patientId: string; value: string | null } | null = null;

      async function fetch(number: string, keep: boolean): Promise<void> {
        const mine = ++ticket;
        patchState(store, { invoice: loading(keep ? store.invoice() : undefined) });
        try {
          const invoice = await api.byNumber(number);
          if (mine === ticket) patchState(store, { invoice: loaded(invoice) });
        } catch (error) {
          if (mine === ticket) {
            patchState(store, {
              invoice: failed(asProblem(error), keep ? store.invoice() : undefined),
            });
          }
        }
      }

      async function reload(): Promise<void> {
        const number = store.number();
        if (number) await fetch(number, true);
      }

      /** Réglages relus à chaque demande : le prochain numéro d'avoir doit être frais. */
      async function loadSettings(): Promise<BillingSettings | null> {
        const mine = ++settingsTicket;
        patchState(store, { settings: loading(store.settings()) });
        try {
          const settings = await settingsApi.load();
          if (mine === settingsTicket) patchState(store, { settings: loaded(settings) });
          return settings;
        } catch (error) {
          if (mine === settingsTicket) {
            patchState(store, { settings: failed(asProblem(error), store.settings()) });
          }
          return null;
        }
      }

      /** Écriture puis relecture ; un 409 qui dit la facture changée la fait relire aussi. */
      async function write(run: (invoice: Invoice) => Promise<unknown>): Promise<WriteOutcome> {
        const invoice = store.invoice().data;
        if (!invoice) return { ok: false, problem: { status: 0, code: 'NO_INVOICE' } };
        try {
          await run(invoice);
        } catch (error) {
          const problem = asProblem(error);
          if (STALE.has(problem.code)) await reload();
          return { ok: false, problem };
        }
        await reload();
        return { ok: true };
      }

      return {
        loadSettings,
        reload,

        /** /facturation/:numero : la facture, puis les réglages (panneaux et dialogues). */
        async open(number: string): Promise<void> {
          if (store.number() !== number) email = null;
          patchState(store, { number });
          void loadSettings();
          await fetch(number, false);
        },

        /** « Réessayer » de l'état d'erreur. */
        retry(): Promise<void> {
          const number = store.number();
          return number ? fetch(number, false) : Promise.resolve();
        },

        /** Paiement (ou remboursement d'un avoir), puis relecture. */
        recordPayment(input: PaymentInput): Promise<WriteOutcome> {
          return write((invoice) => payments.record(invoice.id, input));
        },

        /** Annulation d'un paiement (idempotente), puis relecture. */
        cancelPayment(paymentId: string): Promise<WriteOutcome> {
          return write(() => payments.cancel(paymentId));
        },

        /** Envoi par e-mail, puis relecture (l'envoi s'inscrit dans l'historique). */
        send(input: SendInput): Promise<WriteOutcome> {
          return write((invoice) => api.send(invoice.id, input));
        },

        /**
         * Avoir (POST …/credit-notes). Émis : la facture est relue. 409 CREDIT_NOTE_NUMBER_CHANGED :
         * le numéro suivant, à reconfirmer. 409 INVOICE_VOID ou LINE_ALREADY_CREDITED : relecture.
         */
        async createCreditNote(input: CreditNoteInput): Promise<CreditOutcome> {
          const invoice = store.invoice().data;
          if (!invoice) return { kind: 'refused', problem: { status: 0, code: 'NO_INVOICE' } };
          try {
            const creditNote = await api.creditNote(invoice.id, input);
            await reload();
            return { kind: 'issued', creditNote };
          } catch (error) {
            const problem = asProblem(error);
            const next = problem.extra?.['nextNumber'];
            if (problem.code === 'CREDIT_NOTE_NUMBER_CHANGED' && typeof next === 'string') {
              return { kind: 'number-changed', nextNumber: next };
            }
            if (STALE.has(problem.code)) await reload();
            return { kind: 'refused', problem };
          }
        },

        /** Le PDF rangé, ou la facture acquittée ; 409 INVOICE_NOT_PAID : la facture est relue. */
        async pdf(receipted = false): Promise<InvoiceFile | ApiProblem> {
          const invoice = store.invoice().data;
          if (!invoice) return { status: 0, code: 'NO_INVOICE' };
          try {
            return await api.pdf(invoice.id, receipted);
          } catch (error) {
            const problem = asProblem(error);
            if (STALE.has(problem.code)) await reload();
            return problem;
          }
        },

        /** Reçu d'un paiement (un paiement annulé garde le sien). */
        async receipt(paymentId: string): Promise<InvoiceFile | ApiProblem> {
          try {
            return await payments.receipt(paymentId);
          } catch (error) {
            return asProblem(error);
          }
        },

        /** « Dupliquer » : l'identifiant du brouillon créé, ou le problème. */
        async duplicate(): Promise<string | ApiProblem> {
          const invoice = store.invoice().data;
          if (!invoice) return { status: 0, code: 'NO_INVOICE' };
          try {
            return await api.duplicate(invoice.id);
          } catch (error) {
            return asProblem(error);
          }
        },

        /** Adresse e-mail de la fiche du patient (« À ») ; null sans adresse ou sans réponse. */
        async patientEmail(): Promise<string | null> {
          const invoice = store.invoice().data;
          if (!invoice?.patient.id) return null;
          if (email?.patientId === invoice.patient.id) return email.value;
          try {
            const value = await api.patientEmail(invoice.patient.id);
            email = { patientId: invoice.patient.id, value };
            return value;
          } catch {
            return null;
          }
        },
      };
    },
  ),
);

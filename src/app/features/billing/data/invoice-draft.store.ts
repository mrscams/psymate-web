import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { ApiProblem, asProblem } from '../../../core/http';
import { failed, idle, Loadable, loaded, loading } from '../../../shared/util';
import { BillingSettingsApi } from './billing-settings.api';
import { BillingService, BillingSettings } from './billing-settings.model';
import { InvoiceDraftApi } from './invoice-draft.api';
import {
  AlreadyPaid,
  BillableSessionOption,
  DraftPatch,
  DraftPatient,
  Invoice,
  LineInput,
} from './invoice-draft.model';
import { InvoiceFile, InvoicesApi } from './invoices.api';

/** État de l'enregistrement automatique (fiche 35, barre de l'éditeur). */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

/** Résultat d'une écriture : la facture relue, ou le problème (l'écran le pose où il faut). */
export type WriteResult = { ok: true; invoice: Invoice } | { ok: false; problem: ApiProblem };

/** Issue d'une demande d'émission, telle que le dialogue la traite. */
export type IssueOutcome =
  | { kind: 'issued'; invoice: Invoice }
  /** 409 INVOICE_NUMBER_CHANGED : le dialogue reste ouvert avec le nouveau numéro. */
  | { kind: 'number-changed'; nextNumber: string }
  | { kind: 'refused'; problem: ApiProblem };

interface InvoiceDraftState {
  /** Le brouillon ; idle sur /facturation/nouvelle tant qu'aucun patient n'est choisi. */
  invoice: Loadable<Invoice>;
  /** Réglages : en-tête de la feuille sans brouillon, échéance par défaut, modèle d'e-mail. */
  settings: Loadable<BillingSettings>;
  /** Prestations des réglages (liste de la désignation). */
  services: Loadable<BillingService[]>;
  /** Patient de la facture : adresse de facturation, tarif, e-mail. */
  patient: DraftPatient | null;
  /** Séances à facturer du patient (« Ajouter une séance »). */
  billable: Loadable<BillableSessionOption[]>;
  saveStatus: SaveStatus;
  /** Création du brouillon en cours (choix du patient). */
  creating: boolean;
}

const initialState: InvoiceDraftState = {
  invoice: idle(),
  settings: idle(),
  services: idle(),
  patient: null,
  billable: idle(),
  saveStatus: 'idle',
  creating: false,
};

interface Batch {
  patch: DraftPatch;
  waiters: ((result: WriteResult) => void)[];
}

/**
 * Brouillon de l'éditeur (fiche 35). Une instance par page. L'enregistrement automatique envoie un
 * seul PATCH à la fois : ce qui est demandé pendant un envoi est fusionné (`lines` remplace tout) et
 * part quand la réponse est arrivée ; la facture relue par le serveur (montants, total, TVA, lignes
 * recréées avec de nouveaux `id`) devient la référence. Rien n'est calculé ici.
 */
export const InvoiceDraftStore = signalStore(
  withState(initialState),
  withComputed(({ invoice, services, settings }) => ({
    draft: computed(() => invoice().data),
    serviceList: computed(() => services().data ?? []),
    currentSettings: computed(() => settings().data),
  })),
  withMethods(
    (
      store,
      api = inject(InvoiceDraftApi),
      settingsApi = inject(BillingSettingsApi),
      invoicesApi = inject(InvoicesApi),
    ) => {
      let chain: Promise<void> = Promise.resolve();
      let pending: Batch | null = null;
      /** Dernier PATCH refusé faute de réponse : « Réessayer » le renvoie. */
      let lastFailed: DraftPatch | null = null;
      let patientTicket = 0;

      async function loadSettings(): Promise<void> {
        patchState(store, { settings: loading(store.settings()) });
        try {
          patchState(store, { settings: loaded(await settingsApi.load()) });
        } catch (error) {
          patchState(store, { settings: failed(asProblem(error), store.settings()) });
        }
      }

      async function loadServices(): Promise<void> {
        patchState(store, { services: loading(store.services()) });
        try {
          patchState(store, { services: loaded(await settingsApi.listServices()) });
        } catch (error) {
          patchState(store, { services: failed(asProblem(error), store.services()) });
        }
      }

      /** Fiche et profil de facturation du patient ; sans réponse, l'éditeur s'en passe. */
      async function loadPatient(id: string): Promise<void> {
        const ticket = ++patientTicket;
        if (store.patient()?.id !== id) patchState(store, { patient: null });
        try {
          const patient = await api.patient(id);
          if (ticket === patientTicket) patchState(store, { patient });
        } catch {
          // L'adresse et l'e-mail restent inconnus : la case « Envoyer aussi » n'est pas proposée.
        }
      }

      function accept(invoice: Invoice): void {
        const previous = store.invoice().data;
        patchState(store, { invoice: loaded(invoice) });
        if (previous?.patient.id !== invoice.patient.id) void loadPatient(invoice.patient.id);
      }

      async function flush(): Promise<void> {
        const batch = pending;
        pending = null;
        const id = store.invoice().data?.id;
        if (!batch) return;
        if (!id) {
          const problem: ApiProblem = { status: 0, code: 'NO_DRAFT' };
          for (const resolve of batch.waiters) resolve({ ok: false, problem });
          return;
        }
        // Un PATCH resté sans réponse part avec le suivant (les clés récentes l'emportent).
        const patch = mergePatch(lastFailed ?? {}, batch.patch);
        patchState(store, { saveStatus: 'saving' });
        let result: WriteResult;
        try {
          const invoice = await api.update(id, patch);
          lastFailed = null;
          accept(invoice);
          patchState(store, { saveStatus: pending ? 'saving' : 'saved' });
          result = { ok: true, invoice };
        } catch (error) {
          const problem = asProblem(error);
          // Un refus du serveur (422, 409) se pose sur son champ : seul un échec sans réponse
          // utilisable passe par « Non enregistré », qui reste tant que le PATCH n'est pas renvoyé.
          const transient = problem.status === 0 || problem.status >= 500;
          if (transient) lastFailed = patch;
          const status: SaveStatus = lastFailed ? 'failed' : pending ? 'saving' : 'saved';
          patchState(store, { saveStatus: status });
          result = { ok: false, problem };
        }
        for (const resolve of batch.waiters) resolve(result);
      }

      async function settle(): Promise<void> {
        while (pending) await chain;
        await chain;
      }

      async function open(id: string): Promise<void> {
        patchState(store, { invoice: loading(), saveStatus: 'idle' });
        void loadServices();
        void loadSettings();
        try {
          const invoice = await api.get(id);
          accept(invoice);
          patchState(store, { saveStatus: 'saved' });
        } catch (error) {
          patchState(store, { invoice: failed(asProblem(error)) });
        }
      }

      function save(patch: DraftPatch): Promise<WriteResult> {
        return new Promise((resolve) => {
          if (pending) {
            pending.patch = mergePatch(pending.patch, patch);
            pending.waiters.push(resolve);
            return;
          }
          pending = { patch, waiters: [resolve] };
          chain = chain.then(flush);
        });
      }

      return {
        loadSettings,
        loadServices,
        loadPatient,

        /** /facturation/nouvelle : rien côté serveur ; réglages et prestations pour la saisie. */
        async start(): Promise<void> {
          patchState(store, { invoice: idle(), patient: null, saveStatus: 'idle' });
          await Promise.all([loadSettings(), loadServices()]);
        },

        /** /facturation/brouillons/:id : le brouillon, puis son patient ; prestations et réglages. */
        open,

        /** Choix du patient sur /facturation/nouvelle : POST, avec les lignes déjà saisies. */
        async create(patientId: string, lines: LineInput[]): Promise<WriteResult> {
          patchState(store, { creating: true });
          try {
            const invoice = await api.create(patientId, lines);
            accept(invoice);
            patchState(store, { creating: false, saveStatus: 'saved' });
            return { ok: true, invoice };
          } catch (error) {
            patchState(store, { creating: false });
            return { ok: false, problem: asProblem(error) };
          }
        },

        save,

        /** Attend que l'enregistrement en cours et ceux en attente soient faits. */
        settle,

        /** « Réessayer » de « Non enregistré » : le dernier PATCH refusé faute de réponse. */
        retry(): Promise<WriteResult> | null {
          // Le lot suivant reprend le PATCH resté sans réponse (flush).
          return lastFailed ? save({}) : null;
        },

        /** Séances à facturer du patient, relues à chaque ouverture de la liste. */
        async loadBillable(patientId: string): Promise<void> {
          patchState(store, { billable: loading(store.billable()) });
          try {
            patchState(store, { billable: loaded(await api.billableSessions(patientId)) });
          } catch (error) {
            patchState(store, { billable: failed(asProblem(error), store.billable()) });
          }
        },

        /** DELETE ; null en cas de succès (ou de brouillon déjà supprimé, 404). */
        async remove(): Promise<ApiProblem | null> {
          const id = store.invoice().data?.id;
          if (!id) return null;
          await settle();
          try {
            await api.remove(id);
            return null;
          } catch (error) {
            const problem = asProblem(error);
            return problem.status === 404 ? null : problem;
          }
        },

        /**
         * Émission (POST …/issue). Succès : la facture émise remplace le brouillon. 409
         * INVOICE_NUMBER_CHANGED : le numéro suivant, à reconfirmer. Tout autre refus est rendu.
         */
        async issue(expectedNumber: string, alreadyPaid?: AlreadyPaid): Promise<IssueOutcome> {
          const id = store.invoice().data?.id;
          if (!id) return { kind: 'refused', problem: { status: 0, code: 'NO_DRAFT' } };
          await settle();
          try {
            const invoice = await api.issue(id, expectedNumber, alreadyPaid);
            patchState(store, { invoice: loaded(invoice) });
            return { kind: 'issued', invoice };
          } catch (error) {
            const problem = asProblem(error);
            const next = problem.extra?.['nextNumber'];
            if (problem.code === 'INVOICE_NUMBER_CHANGED' && typeof next === 'string') {
              const draft = store.invoice().data;
              if (draft)
                patchState(store, { invoice: loaded({ ...draft, nextNumberPreview: next }) });
              return { kind: 'number-changed', nextNumber: next };
            }
            return { kind: 'refused', problem };
          }
        },

        /**
         * « Envoyer aussi par e-mail » : POST …/send avec le modèle « Envoi d'une facture » des
         * réglages. Rend null si l'e-mail est parti, le problème sinon (la facture reste émise).
         */
        async send(invoiceId: string, to: string): Promise<ApiProblem | null> {
          if (!store.settings().data) await loadSettings();
          const template = store.settings().data?.emailTemplates.invoice;
          if (!template) return store.settings().problem ?? { status: 0, code: 'NO_TEMPLATE' };
          try {
            await api.send(invoiceId, to, template.subject, template.body);
            return null;
          } catch (error) {
            return asProblem(error);
          }
        },

        /** Numéro d'une facture émise ailleurs (409 INVOICE_ISSUED) : relue par son identifiant. */
        async issuedNumber(): Promise<string | null> {
          const id = store.invoice().data?.id;
          if (!id) return null;
          try {
            return (await api.get(id)).number;
          } catch {
            return null;
          }
        },

        /** « Aperçu PDF » : le brouillon rendu à la demande, avec son filigrane. */
        async pdf(): Promise<InvoiceFile | ApiProblem> {
          const id = store.invoice().data?.id;
          if (!id) return { status: 0, code: 'NO_DRAFT' };
          try {
            return await invoicesApi.pdf(id);
          } catch (error) {
            return asProblem(error);
          }
        },
      };
    },
  ),
);

/**
 * Fusion de deux PATCH (le plus récent l'emporte, `lines` remplace tout) ; une échéance qui n'est
 * pas `date` efface `dueOn` (le serveur la refuserait, INVALID_VALUE).
 */
export function mergePatch(older: DraftPatch, newer: DraftPatch): DraftPatch {
  const merged: DraftPatch = { ...older, ...newer };
  if (merged.dueTerm && merged.dueTerm !== 'date') delete merged.dueOn;
  return merged;
}

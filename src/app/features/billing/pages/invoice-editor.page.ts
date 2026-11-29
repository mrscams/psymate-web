import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  LOCALE_ID,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ActivatedRoute, Router, RouterLink, UrlMatchResult, UrlSegment } from '@angular/router';

import { ApiProblem } from '../../../core/http';
import { formatLocale } from '../../../core/i18n';
import {
  applyProblem,
  clearServerErrors,
  fieldId,
  firstMessage,
  SERVER_ERROR,
} from '../../../shared/forms';
import {
  ConfirmDialogService,
  StateAction,
  StateComponent,
  StatusBannerComponent,
  ToastService,
} from '../../../shared/ui';
import { DateFieldComponent, parseDateText, toIsoDate } from '../../../shared/ui/date-field';
import { MissingItem } from '../data/billing-settings.model';
import {
  AlreadyPaid,
  BillableSessionOption,
  DRAFT_LIMITS,
  DraftPatch,
  INVOICE_DUE_TERMS,
  Invoice,
  InvoiceDueTerm,
  InvoiceLine,
  isDiscount,
  LineFormValue,
  LineInput,
  lineFromForm,
  PAYMENT_MODE_CODES,
  PaymentModeCode,
  PatientChoice,
  parseQuantity,
  priceProblem,
  sessionLineLabel,
  today,
  toLineInput,
} from '../data/invoice-draft.model';
import { InvoiceDraftStore, WriteResult } from '../data/invoice-draft.store';
import { amountInput, formatAmount, formatSignedAmount } from '../data/money';
import {
  EDITOR_MESSAGES,
  INVOICE_DUE_TERM_LABELS,
  missingMessage,
  PAID_MODE_LABELS,
} from '../ui/editor/editor-labels';
import {
  IssueDialogComponent,
  IssueDialogData,
  IssueDialogResult,
} from '../ui/editor/issue-dialog.component';
import { EditorBarComponent } from '../ui/editor/editor-bar.component';
import { PatientFieldComponent } from '../ui/editor/patient-field.component';
import { SessionListComponent } from '../ui/editor/session-list.component';
import { saveFile } from '../ui/invoices/save-file';
import {
  InvoiceSheetComponent,
  issuerFromSettings,
} from '../ui/invoice-sheet/invoice-sheet.component';

/** Attente avant d'enregistrer un texte pendant la frappe (la sortie du champ enregistre aussi). */
export const TEXT_SAVE_DEBOUNCE_MS = 1200;

const MISSING: readonly MissingItem[] = ['siret', 'addressLines', 'service'];

/**
 * Les deux adresses de l'éditeur (fiche 35) : `/facturation/nouvelle` et `/facturation/brouillons/:id`,
 * sur une seule route, pour que la page reste la même quand l'URL devient celle du brouillon après
 * la première écriture (remplacement, sans nouvelle entrée d'historique).
 */
export function invoiceEditorMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments.length === 1 && segments[0].path === 'nouvelle') return { consumed: segments };
  if (segments.length === 2 && segments[0].path === 'brouillons') {
    return { consumed: segments, posParams: { id: segments[1] } };
  }
  return null;
}

type LineGroup = FormGroup<{
  sessionEntryId: FormControl<string | null>;
  serviceId: FormControl<string | null>;
  discount: FormControl<boolean>;
  occurredOn: FormControl<string>;
  dateText: FormControl<string>;
  label: FormControl<string>;
  quantity: FormControl<string>;
  unitPrice: FormControl<string>;
}>;

/** Prix d'une ligne : forme lue avec les autres champs de la ligne (séance, prestation, remise). */
function priceValidator(control: AbstractControl): ValidationErrors | null {
  const line = control.parent as LineGroup | null;
  if (!line) return null;
  const value = line.getRawValue();
  const problem = priceProblem({ ...value, unitPrice: control.value as string });
  if (!problem) return null;
  return problem === 'format' ? { priceFormat: true } : { pricePositive: true };
}

function quantityValidator(control: AbstractControl): ValidationErrors | null {
  return parseQuantity(String(control.value ?? '')) === null ? { quantity: true } : null;
}

/** Message d'un champ de l'éditeur : celui du serveur, puis les règles de forme de la fiche 35. */
function editorMessage(errors: ValidationErrors | null): string | null {
  if (!errors) return null;
  const server = errors[SERVER_ERROR];
  if (typeof server === 'string' && server) return server;
  if (errors['pricePositive']) return EDITOR_MESSAGES.priceRequired;
  if (errors['priceFormat']) return EDITOR_MESSAGES.priceFormat;
  if (errors['quantity']) return EDITOR_MESSAGES.quantity;
  if (errors['lineDate']) return EDITOR_MESSAGES.date;
  if (errors['receivedRequired']) return EDITOR_MESSAGES.receivedOn;
  if (errors['required']) return EDITOR_MESSAGES.label;
  return firstMessage(errors);
}

/**
 * Éditeur d'une facture (fiche 35, maquette facturation/03) : `/facturation/nouvelle` (rien côté
 * serveur avant le choix du patient ; `?patient=` le préremplit) et `/facturation/brouillons/:id`.
 * Barre de l'éditeur (retour, titre, statut, état d'enregistrement, Supprimer, Aperçu PDF, Émettre),
 * colonne de saisie (patient et destinataire, lignes, date et règlement, mention) et aperçu de la
 * feuille dessiné depuis la facture relue. Enregistrement automatique : chaque champ valide part à
 * sa sortie (temporisé pendant la frappe d'un texte), un PATCH à la fois ; après chaque réponse,
 * montants, total et feuille sont ceux de l'API (rien n'est calculé ici, G Q69). L'état d'écran
 * d'une ligne (erreur, focus) se repère par sa position : les `id` changent à chaque PATCH.
 */
@Component({
  selector: 'pm-invoice-editor-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatSlideToggleModule,
    StateComponent,
    StatusBannerComponent,
    DateFieldComponent,
    EditorBarComponent,
    InvoiceSheetComponent,
    PatientFieldComponent,
    SessionListComponent,
  ],
  providers: [InvoiceDraftStore],
  templateUrl: './invoice-editor.page.html',
  styleUrl: './invoice-editor.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoiceEditorPage {
  protected readonly store = inject(InvoiceDraftStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmDialogService);
  private readonly toasts = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  protected readonly locale = inject(LOCALE_ID);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly patientField = viewChild(PatientFieldComponent);

  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  /** Identifiant du brouillon de l'URL ; null sur /facturation/nouvelle. */
  protected readonly routeId = computed(() => this.params().get('id'));

  protected readonly id = (name: string) => fieldId(name);
  protected readonly dueTerms = INVOICE_DUE_TERMS;
  protected readonly dueTermLabels = INVOICE_DUE_TERM_LABELS;
  protected readonly modeLabels = PAID_MODE_LABELS;
  protected readonly limits = DRAFT_LIMITS;

  protected readonly form = this.fb.group({
    recipientOther: [false],
    recipient: this.fb.group({
      name: ['', [Validators.maxLength(DRAFT_LIMITS.recipientName)]],
      addressLines: ['', [Validators.maxLength(DRAFT_LIMITS.recipientAddress)]],
    }),
    issueDate: this.fb.control<string | null>(today(), { updateOn: 'blur' }),
    dueTerm: this.fb.control<InvoiceDueTerm>('on_receipt'),
    dueOn: this.fb.control<string | null>(null, { updateOn: 'blur' }),
    footerNote: ['', [Validators.maxLength(DRAFT_LIMITS.footerNote)]],
    lines: this.fb.array<LineGroup>([]),
    alreadyPaid: this.fb.group({
      enabled: [false],
      mode: this.fb.control<PaymentModeCode>('other'),
      receivedOn: this.fb.control<string | null>(today()),
      reference: ['', [Validators.maxLength(DRAFT_LIMITS.reference)]],
    }),
  });
  protected readonly lines = this.form.controls.lines;
  /** Erreur du champ Patient (aucun patient, patient archivé ou inaccessible). */
  protected readonly patientError = signal<string | null>(null);
  /** Erreur sous les prestations (aucune ligne, sous-total nul). */
  protected readonly linesError = signal<string | null>(null);
  /** Ligne de séance déjà facturée ailleurs (409), repérée par sa position. */
  protected readonly invoicedLine = signal<number | null>(null);
  /** Réglages manquants d'une émission refusée (bandeau). */
  protected readonly missing = signal<MissingItem[]>([]);
  /** Patient choisi sur /facturation/nouvelle, avant la création du brouillon. */
  private readonly pendingPatient = signal<PatientChoice | null>(null);
  protected readonly sessionsOpen = signal(false);
  protected readonly previewOpen = signal(false);
  /** Nombre de lignes de l'écran (le FormArray n'est pas un signal). */
  protected readonly lineCount = signal(0);
  /** Valeurs de l'écran, relues en signal (lignes, interrupteur, case « Déjà réglée »). */
  private readonly formValue = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  /** Touché, statut, erreur posée : les messages de champ se relisent. */
  private readonly formEvents = toSignal(this.form.events, { initialValue: null });

  protected readonly draft = this.store.draft;
  protected readonly loadKind = computed(() => {
    const invoice = this.store.invoice();
    // Un document émis ne montre jamais l'éditeur : chargement jusqu'à la redirection (fiche 36).
    if (invoice.data && invoice.data.status !== 'draft') return 'loading';
    if (!this.routeId()) return null;
    if (invoice.data) return null;
    if (invoice.status === 'error') return this.notFound() ? 'empty' : 'error';
    return 'loading';
  });
  protected readonly notFound = computed(() => {
    const problem = this.store.invoice().problem;
    return problem?.status === 404 || problem?.status === 400;
  });

  protected readonly chosenPatient = computed<PatientChoice | null>(() => {
    const draft = this.draft();
    if (draft) return { id: draft.patient.id, displayName: draft.patient.displayName };
    return this.pendingPatient();
  });
  protected readonly patient = this.store.patient;
  protected readonly billingAddress = computed(() =>
    (this.patient()?.addressLines ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join(', '),
  );
  protected readonly recipientOther = computed(() => this.formValue().recipientOther ?? false);
  protected readonly alreadyPaid = computed(() => this.formValue().alreadyPaid?.enabled ?? false);
  protected readonly dueTerm = computed(() => this.formValue().dueTerm ?? 'on_receipt');

  /** Modes proposés pour « Déjà réglée » : ceux des réglages, puis « Autre ». */
  protected readonly paidModes = computed<PaymentModeCode[]>(() => {
    const accepted =
      this.draft()?.issuer.acceptedModes ??
      this.store.currentSettings()?.payment.acceptedModes ??
      [];
    return PAYMENT_MODE_CODES.filter((mode) => mode === 'other' || accepted.includes(mode));
  });

  protected readonly services = this.store.serviceList;
  protected readonly serviceListId = 'pm-billing-services';

  /** Montant servi de la ligne de cette position, s'il s'agit de la même ligne ; sinon « — ». */
  protected amountAt(index: number): string {
    this.lineCount();
    const server = this.draft()?.lines[index];
    const line = this.lines.at(index)?.getRawValue();
    if (!server || !line || (server.sessionEntryId ?? null) !== (line.sessionEntryId ?? null)) {
      return '—';
    }
    return formatSignedAmount(server.amount, this.locale);
  }

  protected readonly total = computed(() => {
    const draft = this.draft();
    return draft ? formatAmount(draft.total, this.locale) : null;
  });

  protected readonly lineCountLabel = computed(() => {
    const n = this.lineCount();
    if (n === 0) return null;
    return n === 1
      ? $localize`:Nombre de lignes de la facture, une (maquette 03)@@billing.editor.lines.one:1 ligne`
      : $localize`:Nombre de lignes de la facture (maquette 03)@@billing.editor.lines.many:${n}:count: lignes`;
  });

  /** Aide sous les lignes : d'où viennent les lignes de séance ; la remise, si elle est là. */
  protected readonly sessionHint = computed(() => {
    this.lineCount();
    this.formValue();
    const days = this.lines
      .getRawValue()
      .filter((line) => line.sessionEntryId && line.occurredOn)
      .map((line) => line.occurredOn)
      .sort();
    if (days.length === 0) return null;
    if (days.length === 1) {
      const day = this.dayMonth(days[0]);
      return $localize`:Aide sous les lignes, une ligne de séance (maquette 03)@@billing.editor.hint.one:La ligne vient de la séance du ${day}:day:. Retirer une ligne renvoie la séance dans « À facturer ».`;
    }
    const firstDay = days[0];
    const lastDay = days[days.length - 1];
    // « du 12 et du 19 novembre » : le mois n'est écrit qu'une fois s'il est le même (maquette 03).
    const sameMonth = firstDay.slice(0, 7) === lastDay.slice(0, 7);
    const first = sameMonth ? this.dayOnly(firstDay) : this.dayMonth(firstDay);
    const last = this.dayMonth(lastDay);
    if (days.length === 2) {
      return $localize`:Aide sous les lignes, deux lignes de séance (maquette 03)@@billing.editor.hint.two:Les deux lignes viennent des séances du ${first}:first: et du ${last}:second:. Retirer une ligne renvoie la séance dans « À facturer ».`;
    }
    const count = days.length;
    return $localize`:Aide sous les lignes, plusieurs lignes de séance (maquette 03)@@billing.editor.hint.many:Les ${count}:count: lignes viennent des séances du ${first}:first: au ${last}:last:. Retirer une ligne renvoie la séance dans « À facturer ».`;
  });
  protected readonly discountHint = computed(() => {
    this.lineCount();
    return this.formValue().lines?.some((line) => line?.discount) ?? false;
  });

  protected readonly saveLabel = computed(() => {
    const at = this.draft()?.updatedAt;
    if (!at) return null;
    const date = new Date(at);
    if (Number.isNaN(date.getTime())) return null;
    const time = new Intl.DateTimeFormat(formatLocale(this.locale), {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
    return $localize`:État de l'enregistrement automatique (maquette 03)@@billing.editor.saved:Enregistré à ${time}:time:`;
  });

  /** En-tête de la feuille sans brouillon : réglages du moment. */
  protected readonly blankIssuer = computed(() => {
    const settings = this.store.currentSettings();
    return settings ? issuerFromSettings(settings) : null;
  });
  protected readonly blankDate = computed(() => this.formValue().issueDate ?? today());

  protected readonly missingText = computed(() => {
    const items = this.missing();
    if (items.length === 0) return null;
    const list = new Intl.ListFormat(formatLocale(this.locale), { type: 'conjunction' });
    return missingMessage(items, (labels) => list.format(labels));
  });

  protected readonly captionText = $localize`:Légende de l'aperçu de la feuille (maquette 03)@@billing.editor.preview.caption:Aperçu. Le numéro est attribué à l'émission.`;
  protected readonly patientLabel = $localize`:Champ patient de l'éditeur de facture@@billing.editor.patient.label:Patient`;
  protected readonly previewLabel = $localize`:Région de l'aperçu de la feuille (fiche 35, Accessibilité)@@billing.editor.preview.region:Aperçu de la facture`;
  protected readonly completeSettings = $localize`:Lien du bandeau de l'éditeur vers les réglages (maquette 03)@@billing.editor.missing.action:Compléter les réglages`;
  protected readonly notFoundTitle = $localize`:Brouillon introuvable (fiche 35)@@billing.editor.notFound:Ce brouillon n'existe plus`;
  protected readonly errorTitle = $localize`:Erreur de chargement du brouillon@@billing.editor.error.title:Le brouillon n'a pas pu être chargé`;
  protected readonly errorMessage = $localize`:Phrase de l'erreur de chargement du brouillon@@billing.editor.error.message:Vérifiez votre connexion, puis réessayez.`;
  protected readonly retry: StateAction = {
    label: $localize`:Bouton de l'état erreur@@state.error.retry:Réessayer`,
    handler: () => {
      const id = this.routeId();
      if (id) void this.open(id);
    },
  };
  protected readonly backToList: StateAction = {
    label: $localize`:Action du brouillon introuvable@@billing.editor.notFound.back:Retour aux factures`,
    handler: () => void this.router.navigate(['/facturation']),
  };

  /** Ce qui a été envoyé (ou relu) pour chaque rubrique : rien n'est renvoyé à l'identique. */
  private sentLines = '[]';
  private sentFooter: string | null = null;
  private sentRecipient = '';
  /** Saisies de l'utilisateur depuis le dernier envoi : une réponse plus ancienne ne les écrase pas. */
  private edits = 0;
  private syncing = false;
  private textTimer: ReturnType<typeof setTimeout> | undefined;
  private startedFor: string | null | undefined;
  /** Émission en cours (dialogue ouvert) : la navigation revient à issued(). */
  private issuing = false;
  /** Création du brouillon en cours (une seule à la fois). */
  private creation: Promise<boolean> | null = null;

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.syncing) return;
      this.edits++;
      // Patient prérempli (?patient=) : la première saisie crée le brouillon.
      if (!this.draft() && this.pendingPatient()) void this.ensureDraft();
    });

    // Adresse de la page : un brouillon à lire, ou l'éditeur vide (patient de ?patient=).
    effect(() => {
      const id = this.routeId();
      const patient = this.query().get('patient');
      untracked(() => this.follow(id, patient));
    });

    // Éditeur vide : date du jour, échéance et mention par défaut des réglages.
    effect(() => {
      const settings = this.store.currentSettings();
      if (!settings || this.draft()) return;
      untracked(() => {
        this.syncing = true;
        if (this.form.controls.dueTerm.pristine) {
          this.form.controls.dueTerm.setValue(settings.payment.dueTerm);
        }
        if (this.form.controls.footerNote.pristine) {
          this.form.controls.footerNote.setValue(settings.footerNote ?? '');
        }
        this.syncing = false;
      });
    });

    // Un brouillon lu (ou relu) qui n'est plus un brouillon : la facture émise (fiche 36).
    effect(() => {
      const draft = this.draft();
      // Pendant une émission, issued() navigue lui-même après l'envoi par e-mail et le toast.
      if (draft && draft.status !== 'draft' && draft.number && !this.issuing) {
        untracked(
          () => void this.router.navigate(['/facturation', draft.number], { replaceUrl: true }),
        );
      }
    });

    // Bandeau des réglages incomplets : effacé par une relecture des réglages complets.
    effect(() => {
      const settings = this.store.settings();
      if (settings.status === 'loaded' && settings.data?.missing.length === 0) {
        untracked(() => this.missing.set([]));
      }
    });

    // Mode par défaut de « Déjà réglée » : le premier mode accepté.
    effect(() => {
      const modes = this.paidModes();
      untracked(() => {
        const mode = this.form.controls.alreadyPaid.controls.mode;
        if (!mode.pristine && modes.includes(mode.value)) return;
        this.syncing = true;
        mode.setValue(modes[0] ?? 'other');
        this.syncing = false;
      });
    });

    // Champs qui s'enregistrent à leur sortie (updateOn: 'blur') ou à leur choix.
    this.form.controls.issueDate.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      if (this.syncing || !value || this.form.controls.issueDate.invalid) return;
      void this.write({ issueDate: value });
    });
    this.form.controls.dueTerm.valueChanges.pipe(takeUntilDestroyed()).subscribe((term) => {
      if (this.syncing) return;
      if (term !== 'date') {
        void this.write({ dueTerm: term });
        return;
      }
      const dueOn = this.form.controls.dueOn.value;
      if (dueOn) void this.write({ dueTerm: 'date', dueOn });
    });
    this.form.controls.dueOn.valueChanges.pipe(takeUntilDestroyed()).subscribe((dueOn) => {
      if (this.syncing || !dueOn || this.form.controls.dueOn.invalid) return;
      void this.write({ dueTerm: 'date', dueOn });
    });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.textTimer));
  }

  // --- Chargement ----------------------------------------------------------------------------

  private follow(id: string | null, patientParam: string | null): void {
    if (id) {
      if (this.store.draft()?.id === id) return; // l'URL vient de devenir celle du brouillon créé
      if (this.startedFor === id) return;
      this.startedFor = id;
      void this.open(id);
      return;
    }
    if (this.startedFor === null) return;
    this.startedFor = null;
    void this.store.start();
    const patient = patientParam?.trim();
    if (patient) void this.prefill(patient);
  }

  /** Lecture (ou relecture) du brouillon ; l'écran reprend ce qui est lu. */
  private async open(id: string): Promise<void> {
    await this.store.open(id);
    const draft = this.store.draft();
    if (draft) this.sync(draft);
  }

  /**
   * `?patient=` : le champ Patient est prérempli (nom lu par l'API), sans rien créer ; le brouillon
   * naît à la première action dans l'éditeur (ensureDraft), pour ne pas laisser de brouillon
   * orphelin à la simple arrivée (touche N depuis la liste d'un patient).
   */
  private async prefill(patientId: string): Promise<void> {
    await this.store.loadPatient(patientId);
    const patient = this.store.patient();
    if (!patient) {
      this.patientError.set(EDITOR_MESSAGES.patientUnavailable);
      return;
    }
    if (!this.draft())
      this.pendingPatient.set({ id: patient.id, displayName: patient.displayName });
  }

  // --- Patient et destinataire ---------------------------------------------------------------

  protected async pickPatient(choice: PatientChoice): Promise<void> {
    this.patientError.set(null);
    const draft = this.draft();
    if (draft) {
      if (draft.patient.id === choice.id) return;
      const result = await this.store.save({ patientId: choice.id });
      if (!result.ok) {
        // Changement refusé : le champ revient au patient du brouillon.
        this.patientField()?.reset();
        this.applyWriteProblem(result.problem);
        return;
      }
      this.after(result, this.edits);
      return;
    }
    // /facturation/nouvelle : choisir (ou confirmer) le patient crée le brouillon.
    this.pendingPatient.set(choice);
    await this.ensureDraft();
  }

  /**
   * Le brouillon existe, ou il est créé pour le patient choisi ou prérempli (POST, avec les lignes
   * déjà valides), puis l'URL devient la sienne. Une seule création à la fois. Rend false s'il n'y a
   * pas de patient ou si la création est refusée.
   */
  private ensureDraft(): Promise<boolean> {
    if (this.draft()) return Promise.resolve(true);
    const choice = this.pendingPatient();
    if (!choice) return Promise.resolve(false);
    this.creation ??= this.createDraft(choice).finally(() => (this.creation = null));
    return this.creation;
  }

  private async createDraft(choice: PatientChoice): Promise<boolean> {
    const mark = this.edits;
    const lines = this.lines.getRawValue().map(lineFromForm);
    const valid = lines.filter((line): line is LineInput => line !== null);
    const result = await this.store.create(choice.id, valid);
    if (!result.ok) {
      this.pendingPatient.set(null);
      this.applyWriteProblem(result.problem);
      return false;
    }
    const invoice = result.invoice;
    this.startedFor = invoice.id;
    this.linesError.set(null);
    void this.router.navigate(['/facturation', 'brouillons', invoice.id], { replaceUrl: true });
    // Les lignes relues remplacent celles de l'écran si rien n'a changé depuis l'envoi ; sinon la
    // prochaine sortie de champ enverra la différence.
    if (this.edits === mark && lines.every((line) => line !== null)) this.syncLines(invoice);
    else this.sentLines = JSON.stringify(invoice.lines.map(toLineInput));
    this.syncRecipient(invoice);
    this.sentFooter = invoice.footerNote?.trim() || null;
    // Saisies faites avant la création (date, échéance, mention) : envoyées au brouillon créé.
    const patch = this.headerPatch(invoice);
    if (Object.keys(patch).length > 0) void this.write(patch);
    return true;
  }

  /** Interrupteur « Adresser la facture à une autre personne ». */
  protected toggleRecipient(on: boolean): void {
    const group = this.form.controls.recipient;
    if (on) {
      const patient = this.patient();
      if (!group.controls.name.value && patient?.thirdPartyName) {
        group.setValue({
          name: patient.thirdPartyName,
          addressLines: patient.thirdPartyAddress ?? '',
        });
        this.commitRecipient();
      }
      return;
    }
    clearTimeout(this.textTimer);
    group.setValue({ name: '', addressLines: '' });
    this.sentRecipient = '';
    void this.write({ recipient: null });
  }

  protected commitRecipient(): void {
    clearTimeout(this.textTimer);
    const group = this.form.controls.recipient;
    const name = group.controls.name.value.trim();
    if (!this.recipientOther() || !name || group.invalid) return;
    const addressLines = group.controls.addressLines.value.trim();
    const key = JSON.stringify([name, addressLines]);
    if (key === this.sentRecipient) return;
    this.sentRecipient = key;
    void this.write({ recipient: addressLines ? { name, addressLines } : { name } });
  }

  // --- Lignes --------------------------------------------------------------------------------

  private lineGroup(value: Partial<LineFormValue> = {}): LineGroup {
    const group: LineGroup = this.fb.group({
      sessionEntryId: this.fb.control<string | null>(value.sessionEntryId ?? null),
      serviceId: this.fb.control<string | null>(value.serviceId ?? null),
      discount: [value.discount ?? false],
      occurredOn: [value.occurredOn ?? ''],
      dateText: [value.occurredOn ? this.shortDay(value.occurredOn) : ''],
      label: [value.label ?? '', [Validators.required, Validators.maxLength(DRAFT_LIMITS.label)]],
      quantity: [value.quantity ?? '1', [quantityValidator]],
      unitPrice: [value.unitPrice ?? '', [priceValidator]],
    });
    return group;
  }

  private lineValue(line: InvoiceLine): Partial<LineFormValue> {
    return {
      sessionEntryId: line.sessionEntryId,
      serviceId: line.serviceId,
      discount: isDiscount(line),
      occurredOn: line.occurredOn ?? '',
      label: line.label,
      quantity: String(line.quantity),
      unitPrice: amountInput(line.unitPrice, this.locale),
    };
  }

  protected addFree(): void {
    this.linesError.set(null);
    this.lines.push(this.lineGroup());
    this.lineCount.set(this.lines.length);
    this.focusLine(this.lines.length - 1, 'label');
  }

  protected addDiscount(): void {
    this.linesError.set(null);
    this.lines.push(this.lineGroup({ discount: true, label: this.discountLabel }));
    this.lineCount.set(this.lines.length);
    this.focusLine(this.lines.length - 1, 'unitPrice');
  }

  /** Désignation de la ligne « Remise » (maquette 03, cadre 6) : texte de la facture, en français. */
  private readonly discountLabel = 'Remise';

  protected removeLine(index: number): void {
    this.lines.removeAt(index);
    this.lineCount.set(this.lines.length);
    if (this.invoicedLine() === index) this.invoicedLine.set(null);
    this.commitLines();
  }

  /** « Ajouter une séance » : avec un patient prérempli, crée d'abord le brouillon. */
  protected async openSessions(): Promise<void> {
    const patient = this.chosenPatient();
    if (!patient || !(await this.ensureDraft())) return;
    this.sessionsOpen.set(true);
    // Une ligne retirée juste avant rend sa séance : la liste est lue après les enregistrements.
    this.commitLines();
    await this.store.settle();
    void this.store.loadBillable(patient.id);
  }

  protected closeSessions(): void {
    this.sessionsOpen.set(false);
    this.document.querySelector<HTMLElement>('#pm-add-session')?.focus();
  }

  protected retrySessions(): void {
    const patient = this.chosenPatient();
    if (patient) void this.store.loadBillable(patient.id);
  }

  protected readonly presentSessions = computed(() => {
    this.lineCount();
    this.formValue();
    return this.lines
      .getRawValue()
      .map((line) => line.sessionEntryId)
      .filter((id): id is string => Boolean(id));
  });

  protected pickSession(session: BillableSessionOption): void {
    this.sessionsOpen.set(false);
    this.linesError.set(null);
    this.lines.push(
      this.lineGroup({
        sessionEntryId: session.sessionEntryId,
        serviceId: session.serviceId,
        occurredOn: session.occurredOn,
        label: sessionLineLabel(session.occurredOn, session.serviceLabel),
        quantity: '1',
        unitPrice: session.amount === null ? '' : amountInput(session.amount, this.locale),
      }),
    );
    this.lineCount.set(this.lines.length);
    // Séance sans tarif : la ligne reste à l'écran, son erreur de prix visible.
    if (session.amount === null) this.lines.at(this.lines.length - 1).markAllAsTouched();
    this.commitLines();
    this.document.querySelector<HTMLElement>('#pm-add-session')?.focus();
  }

  /** Une désignation choisie dans la liste des prestations remplit la prestation et le prix. */
  protected onLabelChange(index: number): void {
    const line = this.lines.at(index);
    if (!line) return;
    const label = line.controls.label.value.trim();
    const service = this.services().find((item) => item.label === label);
    if (service) {
      const rate = this.patient()?.rate ?? null;
      const price = service.isDefault && rate !== null ? rate : service.price;
      line.controls.serviceId.setValue(service.id);
      line.controls.discount.setValue(false);
      line.controls.unitPrice.setValue(amountInput(price, this.locale));
    } else if (line.controls.serviceId.value) {
      line.controls.serviceId.setValue(null);
    }
    line.controls.unitPrice.updateValueAndValidity();
  }

  /** Date d'une ligne libre : saisie `jj/mm/aaaa` (vide : sans date). */
  protected onDateBlur(index: number): void {
    const line = this.lines.at(index);
    if (!line || line.controls.sessionEntryId.value) return;
    const text = line.controls.dateText.value.trim();
    if (!text) {
      line.controls.occurredOn.setValue('');
      line.controls.dateText.setErrors(null);
    } else {
      const date = parseDateText(text, this.locale, 'day');
      if (!date) {
        line.controls.dateText.setErrors({ lineDate: true });
        line.controls.dateText.markAsTouched();
        return;
      }
      line.controls.occurredOn.setValue(toIsoDate(date, 'day'));
      line.controls.dateText.setValue(this.shortDay(toIsoDate(date, 'day')));
    }
    this.commitLines();
  }

  /** Frappe dans la désignation : enregistrée après une pause. */
  protected onLabelInput(): void {
    clearTimeout(this.textTimer);
    this.textTimer = setTimeout(() => this.commitLines(), TEXT_SAVE_DEBOUNCE_MS);
  }

  /** Envoie les lignes si elles ont changé et que toutes ont une forme valide. */
  protected commitLines(): void {
    clearTimeout(this.textTimer);
    const values = this.lines.getRawValue();
    const inputs = values.map(lineFromForm);
    if (inputs.some((input) => input === null)) {
      this.lines.controls.forEach((line, index) => {
        if (inputs[index] === null && this.touchedLine(line)) line.markAllAsTouched();
      });
      return;
    }
    const key = JSON.stringify(inputs);
    if (key === this.sentLines || !this.draft()) return;
    this.sentLines = key;
    this.linesError.set(null);
    void this.write({ lines: inputs as LineInput[] });
  }

  private touchedLine(line: LineGroup): boolean {
    return Object.values(line.controls).some((control) => control.touched || control.dirty);
  }

  protected lineMessages(index: number): string[] {
    this.formValue();
    this.formEvents();
    const line = this.lines.at(index);
    if (!line) return [];
    const messages = Object.values(line.controls)
      .filter((control) => control.invalid && (control.touched || control.dirty))
      .map((control) => editorMessage(control.errors))
      .filter((message): message is string => Boolean(message));
    if (this.invoicedLine() === index) messages.unshift(EDITOR_MESSAGES.sessionInvoiced);
    return [...new Set(messages)];
  }

  protected invalid(control: AbstractControl): boolean {
    this.formEvents();
    return control.invalid && (control.touched || control.dirty);
  }

  /** Message d'un champ (serveur, puis forme). */
  protected message(control: AbstractControl): string {
    this.formEvents();
    return editorMessage(control.errors) ?? '';
  }

  protected lineFieldId(index: number, name: string): string {
    return fieldId(`lines[${index}].${name}`);
  }

  protected lineName(name: 'date' | 'label' | 'quantity' | 'unitPrice' | 'remove', index: number) {
    const n = index + 1;
    switch (name) {
      case 'date':
        return $localize`:Nom accessible du champ date d'une ligne (fiche 35)@@billing.editor.line.date:Date, ligne ${n}:n:`;
      case 'label':
        return $localize`:Nom accessible de la désignation d'une ligne (fiche 35)@@billing.editor.line.label:Désignation, ligne ${n}:n:`;
      case 'quantity':
        return $localize`:Nom accessible de la quantité d'une ligne (fiche 35)@@billing.editor.line.quantity:Quantité, ligne ${n}:n:`;
      case 'unitPrice':
        return $localize`:Nom accessible du prix unitaire d'une ligne (fiche 35)@@billing.editor.line.unitPrice:Prix unitaire, ligne ${n}:n:`;
      case 'remove':
        return $localize`:Nom accessible du bouton retirer une ligne (fiche 35)@@billing.editor.line.remove:Retirer la ligne ${n}:n:`;
    }
  }

  private focusLine(index: number, name: 'label' | 'unitPrice'): void {
    setTimeout(() => this.document.getElementById(this.lineFieldId(index, name))?.focus());
  }

  // --- Mention -------------------------------------------------------------------------------

  protected onFooterInput(): void {
    clearTimeout(this.textTimer);
    this.textTimer = setTimeout(() => this.commitFooter(), TEXT_SAVE_DEBOUNCE_MS);
  }

  protected onRecipientInput(): void {
    clearTimeout(this.textTimer);
    this.textTimer = setTimeout(() => this.commitRecipient(), TEXT_SAVE_DEBOUNCE_MS);
  }

  protected commitFooter(): void {
    clearTimeout(this.textTimer);
    const control = this.form.controls.footerNote;
    if (control.invalid || !this.draft()) return;
    const value = control.value.trim() || null;
    if (value === this.sentFooter) return;
    this.sentFooter = value;
    void this.write({ footerNote: value });
  }

  // --- Enregistrement ------------------------------------------------------------------------

  /** Un PATCH (fusionné avec ceux en attente) ; sa réponse met l'écran à jour. */
  private async write(patch: DraftPatch): Promise<void> {
    if (!this.draft()) return;
    const mark = this.edits;
    const result = await this.store.save(patch);
    if (!result.ok) {
      this.applyWriteProblem(result.problem);
      return;
    }
    this.after(result, mark);
  }

  /** Réponse d'un PATCH : la facture relue ; l'écran s'y aligne s'il n'a pas changé depuis. */
  private after(result: WriteResult, mark: number): void {
    if (!result.ok) return;
    clearServerErrors(this.form);
    this.invoicedLine.set(null);
    if (this.edits === mark && this.store.saveStatus() !== 'saving') this.realign(result.invoice);
  }

  /**
   * Après un enregistrement : l'en-tête reprend la facture relue ; les lignes seulement si celles
   * de l'écran sont toutes valides et égales à ce qui a été envoyé (une ligne pas encore valide,
   * « Ligne libre » ou « Remise » sans prix, n'est jamais effacée par l'enregistrement d'un autre
   * champ).
   */
  private realign(invoice: Invoice): void {
    const screen = JSON.stringify(this.lines.getRawValue().map(lineFromForm));
    if (screen === this.sentLines) this.syncLines(invoice);
    this.syncHeader(invoice);
  }

  protected retrySave(): void {
    const pending = this.store.retry();
    const mark = this.edits;
    void pending?.then((result) =>
      result.ok ? this.after(result, mark) : this.applyWriteProblem(result.problem),
    );
  }

  /** Un refus du serveur à un PATCH ou à la création : sous son champ, ou à sa place. */
  private applyWriteProblem(problem: ApiProblem): void {
    if (problem.status === 0 || problem.status >= 500 || problem.status === 429) return;
    switch (problem.code) {
      case 'VALIDATION_FAILED': {
        const { unmatched } = applyProblem(this.form, problem);
        const patient = unmatched.find((error) => error.field === 'patientId');
        if (patient) this.patientError.set(patient.message);
        const lines = unmatched.find((error) => error.field === 'lines');
        if (lines) this.linesError.set(lines.message);
        // Une erreur posée sur un champ : le prochain envoi de la même valeur doit repartir.
        this.sentLines = '';
        this.sentFooter = null;
        this.sentRecipient = '';
        return;
      }
      case 'SESSION_ALREADY_INVOICED': {
        const session = problem.extra?.['sessionEntryId'];
        const index = this.lines.getRawValue().findIndex((line) => line.sessionEntryId === session);
        this.invoicedLine.set(index >= 0 ? index : null);
        this.sentLines = '';
        return;
      }
      case 'PATIENT_ARCHIVED':
        this.patientError.set(EDITOR_MESSAGES.patientArchived);
        return;
      case 'PATIENT_NOT_FOUND':
        this.patientError.set(EDITOR_MESSAGES.patientUnavailable);
        return;
      case 'RATE_REQUIRED': {
        this.markSessionPrice(problem.extra?.['sessionEntryId']);
        return;
      }
      case 'INVOICE_ISSUED':
        void this.toIssued();
        return;
      case 'INVOICE_NOT_FOUND': {
        const id = this.routeId();
        if (id) void this.open(id);
        return;
      }
      case 'SESSION_NOT_BILLABLE': {
        // Séance archivée ou devenue non facturable : le brouillon est relu, le message reste.
        const id = this.routeId() ?? this.draft()?.id;
        if (id)
          void this.open(id).then(() => this.linesError.set(EDITOR_MESSAGES.sessionNotBillable));
        return;
      }
      default:
        this.linesError.set(EDITOR_MESSAGES.failed);
    }
  }

  private markSessionPrice(session: unknown): void {
    const index = this.lines.getRawValue().findIndex((line) => line.sessionEntryId === session);
    const control = this.lines.at(index)?.controls.unitPrice;
    if (!control) return;
    control.setErrors({ ...(control.errors ?? {}), pricePositive: true });
    control.markAsTouched();
  }

  /** Le brouillon a été émis ailleurs (409 INVOICE_ISSUED) : la facture, et un toast. */
  private async toIssued(): Promise<void> {
    const number = await this.store.issuedNumber();
    this.toasts.info(
      $localize`:Toast quand le brouillon a été émis ailleurs (409 INVOICE_ISSUED)@@billing.editor.alreadyIssued:Ce brouillon a déjà été émis.`,
    );
    await this.router.navigate(number ? ['/facturation', number] : ['/facturation'], {
      replaceUrl: true,
    });
  }

  /** L'écran reprend la facture relue : lignes, destinataire, dates, mention. */
  private sync(invoice: Invoice): void {
    this.syncLines(invoice);
    this.syncHeader(invoice);
  }

  private syncLines(invoice: Invoice): void {
    const syncing = this.syncing;
    this.syncing = true;
    const values = invoice.lines.map((line) => this.lineValue(line));
    if (values.length === this.lines.length) {
      values.forEach((value, index) => {
        const line = this.lines.at(index);
        line.patchValue({
          ...value,
          dateText: value.occurredOn ? this.shortDay(value.occurredOn) : '',
        });
        line.controls.unitPrice.updateValueAndValidity();
      });
    } else {
      this.lines.clear();
      values.forEach((value) => this.lines.push(this.lineGroup(value)));
    }
    this.lineCount.set(this.lines.length);
    this.sentLines = JSON.stringify(invoice.lines.map(toLineInput));
    this.syncing = syncing;
  }

  private syncHeader(invoice: Invoice): void {
    const syncing = this.syncing;
    this.syncing = true;
    this.form.patchValue({
      issueDate: invoice.issueDate,
      dueTerm: invoice.dueTerm,
      dueOn: invoice.dueTerm === 'date' ? invoice.dueOn : null,
      footerNote: invoice.footerNote ?? '',
    });
    this.syncRecipient(invoice);
    this.sentFooter = invoice.footerNote?.trim() || null;
    this.syncing = syncing;
  }

  /** Destinataire relu : l'interrupteur s'allume quand un tiers est destinataire (« Pour : … »). */
  private syncRecipient(invoice: Invoice): void {
    const syncing = this.syncing;
    this.syncing = true;
    const other = invoice.recipient.patientName !== null;
    if (other) {
      this.form.controls.recipientOther.setValue(true);
      this.form.controls.recipient.setValue({
        name: invoice.recipient.name,
        addressLines: invoice.recipient.addressLines ?? '',
      });
      this.sentRecipient = JSON.stringify([
        invoice.recipient.name,
        invoice.recipient.addressLines ?? '',
      ]);
    }
    this.syncing = syncing;
  }

  /** Saisies de l'éditeur vide à envoyer au brouillon créé. */
  private headerPatch(invoice: Invoice): DraftPatch {
    const patch: DraftPatch = {};
    const { controls } = this.form;
    const value = this.form.getRawValue();
    // Seuls les champs modifiés par l'utilisateur partent : la date du jour du navigateur n'est
    // jamais envoyée d'elle-même (le serveur prend le jour de Paris).
    if (controls.issueDate.dirty && value.issueDate && value.issueDate !== invoice.issueDate) {
      patch.issueDate = value.issueDate;
    }
    if ((controls.dueTerm.dirty || controls.dueOn.dirty) && value.dueTerm !== invoice.dueTerm) {
      if (value.dueTerm !== 'date') patch.dueTerm = value.dueTerm;
      else if (value.dueOn) Object.assign(patch, { dueTerm: 'date', dueOn: value.dueOn });
    }
    const note = value.footerNote.trim() || null;
    if (controls.footerNote.dirty && note !== (invoice.footerNote?.trim() || null)) {
      patch.footerNote = note;
    }
    return patch;
  }

  // --- Barre ---------------------------------------------------------------------------------

  protected async remove(): Promise<void> {
    if (!this.draft()) return;
    const confirmed = await this.confirm.confirm({
      title: $localize`:Titre de la confirmation de suppression du brouillon (éditeur)@@billing.editor.delete.title:Supprimer le brouillon ?`,
      description: $localize`:Description de la suppression du brouillon depuis l'éditeur@@billing.editor.delete.text:Le brouillon sera supprimé. Ses séances reviennent dans « À facturer ».`,
      confirmLabel: $localize`:Bouton de confirmation de la suppression du brouillon (éditeur)@@billing.editor.delete.confirm:Supprimer`,
      destructive: true,
    });
    if (!confirmed) return;
    const problem = await this.store.remove();
    if (!problem) {
      await this.router.navigate(['/facturation']);
      return;
    }
    if (problem.code === 'INVOICE_ISSUED') {
      await this.toIssued();
      return;
    }
    this.toasts.warning(
      $localize`:Toast, suppression du brouillon refusée@@billing.editor.delete.failed:Le brouillon n'a pas pu être supprimé. Réessayez.`,
    );
  }

  protected async downloadPdf(): Promise<void> {
    if (!this.draft()) return;
    const file = await this.store.pdf();
    if ('blob' in file) {
      saveFile(this.document, file);
      return;
    }
    this.toasts.warning(
      $localize`:Toast, aperçu PDF du brouillon non téléchargé@@billing.editor.pdfFailed:Le PDF n'a pas pu être téléchargé. Réessayez.`,
    );
  }

  /** « Émettre la facture » : forme vérifiée, enregistrements faits, puis le dialogue. */
  protected async issue(trigger: HTMLElement): Promise<void> {
    this.linesError.set(null);
    if (!this.draft() && this.pendingPatient() && this.lines.length > 0) await this.ensureDraft();
    const draft = this.draft();
    if (!draft) {
      if (!this.chosenPatient()) {
        this.patientError.set(EDITOR_MESSAGES.patientRequired);
        this.patientField()?.focus();
      }
      if (this.lines.length === 0) this.linesError.set(EDITOR_MESSAGES.noLine);
      return;
    }
    if (this.lines.length === 0) {
      this.linesError.set(EDITOR_MESSAGES.noLine);
      return;
    }
    const paid = this.form.controls.alreadyPaid;
    const receivedOn = paid.controls.receivedOn;
    const missingDate = paid.controls.enabled.value && !receivedOn.value;
    if (missingDate) {
      // « Déjà réglée » cochée : « Reçu le » est requis, message sous le champ.
      receivedOn.setErrors({ ...(receivedOn.errors ?? {}), receivedRequired: true });
      receivedOn.markAsTouched();
    }
    if (this.lines.invalid || missingDate) {
      this.lines.markAllAsTouched();
      paid.markAllAsTouched();
      this.formValueTick();
      return;
    }
    this.commitLines();
    this.commitFooter();
    this.commitRecipient();
    await this.store.settle();
    const current = this.draft();
    if (!current || current.status !== 'draft') return;
    this.issuing = true;
    const ref = this.dialog.open<IssueDialogComponent, IssueDialogData, IssueDialogResult>(
      IssueDialogComponent,
      {
        data: {
          number: current.nextNumberPreview ?? '',
          date: this.longDay(current.issueDate),
          total: formatAmount(current.total, this.locale),
          recipient: current.recipient.name,
          email: this.patient()?.email ?? null,
          issue: (expected) => this.store.issue(expected, this.paidValue()),
        },
        width: '520px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
      },
    );
    ref.afterClosed().subscribe((result) => {
      if (result?.kind === 'issued') {
        void this.issued(result.invoice, result.send);
        return;
      }
      this.issuing = false;
      if (!result) {
        trigger.focus();
        return;
      }
      this.applyIssueProblem(result.problem);
    });
  }

  private paidValue(): AlreadyPaid | undefined {
    const paid = this.form.controls.alreadyPaid.getRawValue();
    if (!paid.enabled || !paid.receivedOn) return undefined;
    const reference = paid.reference.trim();
    return {
      mode: paid.mode,
      receivedOn: paid.receivedOn,
      ...(reference ? { reference } : {}),
    };
  }

  /** Émise : envoi par e-mail s'il est demandé, puis la facture (fiche 36) et le toast. */
  private async issued(invoice: Invoice, send: boolean): Promise<void> {
    const number = invoice.number ?? '';
    const email = this.patient()?.email;
    if (send && email) {
      const problem = await this.store.send(invoice.id, email);
      if (problem) {
        this.toasts.warning(
          $localize`:Toast, facture émise mais e-mail non envoyé@@billing.editor.sendFailed:La facture ${number}:number: est émise, mais l'e-mail n'a pas pu être envoyé. Renvoyez-le depuis la facture.`,
        );
      }
    }
    this.toasts.success(
      $localize`:Toast après l'émission d'une facture (fiche 35)@@billing.editor.issued:Facture ${number}:number: émise`,
    );
    await this.router.navigate(['/facturation', number], { replaceUrl: true });
  }

  /** Émission refusée : bandeau des réglages, champ fautif, ligne signalée. */
  private applyIssueProblem(problem: ApiProblem): void {
    switch (problem.code) {
      case 'BILLING_SETTINGS_INCOMPLETE': {
        const fields = (problem.errors ?? []).map((error) => error.field);
        const items = MISSING.filter((item) => fields.includes(item));
        this.missing.set(items.length > 0 ? items : [...MISSING]);
        this.document
          .querySelector<HTMLElement>('.ed-banner')
          ?.scrollIntoView?.({ block: 'nearest' });
        return;
      }
      case 'EMPTY_INVOICE':
        this.linesError.set(EDITOR_MESSAGES.emptyInvoice);
        return;
      case 'VALIDATION_FAILED': {
        const { unmatched } = applyProblem(this.form, problem);
        if (unmatched.length > 0) this.linesError.set(unmatched[0].message);
        this.formValueTick();
        return;
      }
      default:
        this.applyWriteProblem(problem);
        this.formValueTick();
    }
  }

  /** Force la relecture des messages de champ après une erreur posée hors saisie. */
  private formValueTick(): void {
    this.form.updateValueAndValidity({ emitEvent: true });
  }

  protected togglePreview(): void {
    this.previewOpen.update((open) => !open);
  }

  // --- Dates ---------------------------------------------------------------------------------

  private dayMonth(value: string): string {
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(formatLocale(this.locale), {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(date);
  }

  /** « 12 » : le jour seul, quand le mois suit (« du 12 et du 19 novembre »). */
  private dayOnly(value: string): string {
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(formatLocale(this.locale), {
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }

  private longDay(value: string): string {
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(formatLocale(this.locale), {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(date);
  }

  protected shortDay(value: string): string {
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(formatLocale(this.locale), {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }
}

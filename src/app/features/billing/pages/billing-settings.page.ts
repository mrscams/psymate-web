import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { fromEvent, map, skip } from 'rxjs';

import { SubjectLabelPipe } from '../../../core/i18n';
import { ApiProblem } from '../../../core/http';
import {
  applyProblem,
  clearServerErrors,
  fieldId,
  FieldErrorsComponent,
  firstInvalidField,
} from '../../../shared/forms';
import {
  ConfirmDialogService,
  SidePanelService,
  StateComponent,
  ToastService,
} from '../../../shared/ui';
import { stateKind } from '../../../shared/util';
import {
  BillingService,
  BillingSettings,
  DUE_TERMS,
  EmailTemplate,
  EmailTemplateKey,
  numberSuffix,
  PAYMENT_MODES,
  PaymentMode,
  SETTINGS_LIMITS,
  SettingsFormValue,
  toFormValue,
  toInput,
  VAT_REGIMES,
  VatRegime,
  vatMention,
} from '../data/billing-settings.model';
import { BillingSettingsStore } from '../data/billing-settings.store';
import {
  EmailTemplatePanelComponent,
  EmailTemplatePanelData,
} from '../ui/settings/email-template-panel.component';
import {
  IbanDialogComponent,
  IbanDialogData,
  IbanDialogResult,
} from '../ui/settings/iban-dialog.component';
import { ServicePanelComponent, ServicePanelData } from '../ui/settings/service-panel.component';
import { ServicesTableComponent } from '../ui/settings/services-table.component';
import {
  buildSettingsForm,
  changedFields,
  joinLabels,
  MISSING_SECTION,
  previewOf,
} from '../ui/settings/settings-form';
import {
  DUE_TERM_LABELS,
  EMAIL_TEMPLATE_LABELS,
  PAYMENT_MODE_LABELS,
  SETTINGS_LABELS,
  SETTINGS_MESSAGES,
  SETTINGS_SECTIONS,
  SettingsSection,
} from '../ui/settings/settings-labels';
import { SettingsPreviewComponent } from '../ui/settings/settings-preview.component';

/** Codes dont la maquette 07 propose le texte : « Obligatoire pour ce régime. » */
const REQUIRED_FOR_REGIME = new Set(['VAT_RATE_REQUIRED', 'VAT_NUMBER_REQUIRED']);

/**
 * Onglet Réglages (/facturation/reglages, fiche 39, maquette facturation/07) : sommaire à ancres,
 * formulaire en six rubriques avec une seule barre d'enregistrement, aperçu d'une facture d'exemple.
 * Prestations et IBAN s'enregistrent à part, tout de suite (panneau, dialogue) ; les modèles
 * d'e-mail passent par la barre (PUT /api/me/billing-settings). Quitter avec des modifications
 * demande confirmation (garde de la route). Arrivée sur une ancre : rubrique en vue, focus sur le
 * premier champ de `missing` de cette rubrique.
 */
@Component({
  selector: 'pm-billing-settings-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatSlideToggleModule,
    StateComponent,
    FieldErrorsComponent,
    SubjectLabelPipe,
    ServicesTableComponent,
    SettingsPreviewComponent,
  ],
  templateUrl: './billing-settings.page.html',
  styleUrl: './billing-settings.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingSettingsPage {
  protected readonly store = inject(BillingSettingsStore);
  protected readonly locale = inject(LOCALE_ID);
  private readonly route = inject(ActivatedRoute);
  private readonly panels = inject(SidePanelService);
  private readonly dialog = inject(MatDialog);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly labels = SETTINGS_LABELS;
  protected readonly sections = SETTINGS_SECTIONS;
  protected readonly regimes = VAT_REGIMES;
  protected readonly dueTerms = DUE_TERMS;
  protected readonly dueTermLabels = DUE_TERM_LABELS;
  protected readonly modes = PAYMENT_MODES;
  protected readonly modeLabels = PAYMENT_MODE_LABELS;
  protected readonly templateLabels = EMAIL_TEMPLATE_LABELS;
  protected readonly limits = SETTINGS_LIMITS;
  protected readonly fieldId = fieldId;
  protected readonly templateKeys: readonly EmailTemplateKey[] = ['invoice', 'reminder'];

  protected readonly form = buildSettingsForm(inject(FormBuilder));
  private readonly value = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue() as SettingsFormValue)),
    { initialValue: this.form.getRawValue() as SettingsFormValue },
  );
  /** Valeurs relues du serveur, référence des modifications en attente. */
  private readonly baseline = signal<SettingsFormValue | null>(null);

  protected readonly settings = computed(() => this.store.current());
  protected readonly pageState = computed(() =>
    this.baseline() ? null : stateKind(this.store.settings()),
  );
  protected readonly changes = computed(() => {
    const baseline = this.baseline();
    return baseline ? changedFields(baseline, this.value()) : [];
  });
  protected readonly unsavedText = computed(() => unsavedMessage(this.changes(), this.locale));
  protected readonly preview = computed(() => {
    const settings = this.settings();
    return settings ? previewOf(settings, this.value()) : null;
  });
  protected readonly locked = computed(() => this.settings()?.numbering.locked ?? false);
  protected readonly invoiceSuffix = computed(() => suffixOf(this.settings(), 'invoice'));
  protected readonly creditNoteSuffix = computed(() => suffixOf(this.settings(), 'creditNote'));

  protected readonly active = signal<SettingsSection>('identite');
  protected readonly saveMessage = signal<string | null>(null);
  protected readonly serviceBusy = signal(false);
  /** Choix fait pendant l'envoi du précédent : il part ensuite, seul. */
  private nextDefault: BillingService | null = null;
  protected readonly serviceMessage = signal<string | null>(null);

  protected readonly errorTitle = $localize`:Titre de l'erreur de chargement des réglages de facturation@@billing.settings.errorTitle:Impossible de charger les réglages`;
  protected readonly retry = {
    label: $localize`:Bouton réessayer du chargement des réglages de facturation@@billing.settings.retry:Réessayer`,
    handler: () => void this.open(),
  };

  constructor() {
    void this.open();
    this.route.fragment
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe((fragment) => this.reveal(fragment, false));
    afterNextRender(() => {
      fromEvent(this.document.defaultView ?? window, 'scroll', { passive: true })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.spy());
    });
  }

  /** Garde de la route : confirmation tant que des modifications ne sont pas enregistrées. */
  async canLeave(): Promise<boolean> {
    if (this.changes().length === 0) return true;
    return this.confirmDialog.confirm({
      title: $localize`:Confirmation avant de quitter les réglages de facturation modifiés@@billing.settings.leave.title:Quitter sans enregistrer ?`,
      description: this.unsavedText() ?? undefined,
      confirmLabel: $localize`:Bouton de la confirmation de sortie des réglages de facturation@@billing.settings.leave.confirm:Quitter`,
    });
  }

  /** Adresse sur autant de lignes qu'elle en compte (une à quatre). */
  protected readonly addressRows = computed(() =>
    Math.min(4, Math.max(1, this.value().addressLines.split('\n').length)),
  );

  /** Largeur d'un préfixe en caractères (police à chasse fixe). */
  protected prefixSize(value: string): number {
    return Math.max(1, value.length);
  }

  protected regimeLabel(regime: VatRegime): string {
    return regimeLabel(regime);
  }

  /** Texte d'une carte de TVA : la mention (celle de l'API pour le régime enregistré). */
  protected regimeDescription(regime: VatRegime): string {
    const settings = this.settings();
    const mention = settings ? vatMention(regime, settings.vat) : null;
    return regime === 'liable' || !mention ? liableDescription() : mentionDescription(mention);
  }

  protected modeOn(mode: PaymentMode): boolean {
    return this.value().payment.acceptedModes.includes(mode);
  }

  protected toggleMode(mode: PaymentMode): void {
    const control = this.form.controls.payment.controls.acceptedModes;
    const modes = control.value;
    control.setValue(modes.includes(mode) ? modes.filter((m) => m !== mode) : [...modes, mode]);
    control.markAsDirty();
  }

  protected subjectOf(key: EmailTemplateKey): string {
    return this.value().emailTemplates[key].subject;
  }

  protected async save(): Promise<void> {
    if (this.store.saving()) return;
    this.saveMessage.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }
    const problem = await this.store.save(toInput(this.form.getRawValue() as SettingsFormValue));
    if (!problem) {
      this.toast.success(SETTINGS_MESSAGES.saved);
      const settings = this.store.current();
      if (settings) this.reset(settings);
      return;
    }
    await this.refused(problem);
  }

  protected cancel(): void {
    const baseline = this.baseline();
    if (!baseline) return;
    this.saveMessage.set(null);
    this.form.reset(baseline);
    clearServerErrors(this.form);
  }

  protected openService(service: BillingService | null): void {
    this.serviceMessage.set(null);
    this.panels.open<ServicePanelComponent, ServicePanelData, boolean>(ServicePanelComponent, {
      data: { service },
    });
  }

  /**
   * Bouton radio « Par défaut » : un PATCH à la fois. Un choix fait pendant l'envoi (flèches du
   * groupe radio) attend la fin de l'appel ; seul le dernier part, puis la liste est relue.
   */
  protected async makeDefault(service: BillingService): Promise<void> {
    if (this.serviceBusy()) {
      this.nextDefault = service;
      return;
    }
    this.serviceBusy.set(true);
    this.serviceMessage.set(null);
    let choice: BillingService | null = service;
    let failed = false;
    while (choice) {
      this.nextDefault = null;
      failed = (await this.store.makeDefault(choice.id)) !== null;
      // Lu par une fonction : l'appel attendu a pu le poser entre-temps.
      const next = this.pendingDefault();
      choice = failed || !next || next.id === choice.id ? null : next;
    }
    this.nextDefault = null;
    this.serviceBusy.set(false);
    if (failed) {
      this.serviceMessage.set(SETTINGS_MESSAGES.unavailable);
      // Le bouton radio revient sur la prestation par défaut enregistrée.
      await this.store.reloadServices();
    }
  }

  private pendingDefault(): BillingService | null {
    return this.nextDefault;
  }

  protected openTemplate(key: EmailTemplateKey): void {
    const group = this.form.controls.emailTemplates.controls[key];
    const ref = this.panels.open<
      EmailTemplatePanelComponent,
      EmailTemplatePanelData,
      EmailTemplate
    >(EmailTemplatePanelComponent, {
      data: { title: EMAIL_TEMPLATE_LABELS[key], template: group.getRawValue() },
    });
    void ref?.closed.then((template) => {
      if (!template) return;
      group.setValue(template);
      group.markAsDirty();
    });
  }

  protected openIban(): void {
    const ref = this.dialog.open<IbanDialogComponent, IbanDialogData, IbanDialogResult>(
      IbanDialogComponent,
      {
        data: { hasIban: Boolean(this.settings()?.payment.ibanLast4) },
        width: '520px',
        maxWidth: 'calc(100vw - 32px)',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
      },
    );
    ref.afterClosed().subscribe((result) => {
      if (result === 'saved') {
        this.toast.success(
          $localize`:Toast après l'enregistrement de l'IBAN@@billing.settings.iban.saved:IBAN enregistré`,
        );
      } else if (result === 'removed') {
        this.toast.success(
          $localize`:Toast après le retrait de l'IBAN@@billing.settings.iban.removed:IBAN retiré`,
        );
      }
    });
  }

  private async open(): Promise<void> {
    await this.store.load();
    const settings = this.store.current();
    if (this.store.settings().status !== 'loaded' || !settings) return;
    this.reset(settings);
    afterNextRender(() => this.reveal(this.route.snapshot.fragment, true), {
      injector: this.injector,
    });
  }

  /** Le formulaire repart des réglages relus : la barre revient à l'état neutre. */
  private reset(settings: BillingSettings): void {
    const value = toFormValue(settings, this.locale);
    this.form.reset(value);
    clearServerErrors(this.form);
    this.baseline.set(value);
  }

  private async refused(problem: ApiProblem): Promise<void> {
    if (problem.status === 409 && problem.code === 'NUMBERING_LOCKED') {
      // Une première facture vient d'être émise : préfixes relus et verrouillés, le reste gardé.
      this.toast.warning(SETTINGS_MESSAGES.numberingLocked);
      await this.store.reloadSettings();
      const numbering = this.store.current()?.numbering;
      const baseline = this.baseline();
      if (!numbering || !baseline) return;
      const prefixes = {
        invoicePrefix: numbering.invoicePrefix,
        creditNotePrefix: numbering.creditNotePrefix,
      };
      this.form.controls.numbering.setValue(prefixes);
      this.baseline.set({ ...baseline, numbering: prefixes });
      return;
    }
    if (problem.status === 422 && problem.errors?.length) {
      const errors = problem.errors.map((error) =>
        REQUIRED_FOR_REGIME.has(error.code)
          ? { ...error, message: SETTINGS_MESSAGES.requiredForRegime }
          : error,
      );
      const { unmatched } = applyProblem(this.form, { ...problem, errors });
      if (unmatched.length > 0) {
        this.saveMessage.set(unmatched.map((error) => error.message).join(' '));
      }
      this.focusFirstInvalid();
      return;
    }
    this.saveMessage.set(SETTINGS_MESSAGES.unavailable);
  }

  private focusFirstInvalid(): void {
    const path = firstInvalidField(this.form);
    if (!path) return;
    // Un modèle d'e-mail se corrige dans son panneau : le focus va à son « Modifier ».
    const target = path.startsWith('emailTemplates.')
      ? path.split('.').slice(0, 2).join('.')
      : path;
    afterNextRender(() => this.document.getElementById(fieldId(target))?.focus(), {
      injector: this.injector,
    });
  }

  /** Rubrique de l'ancre en vue ; à l'arrivée, focus sur le premier manque de cette rubrique. */
  private reveal(fragment: string | null, arrival: boolean): void {
    const section = this.sections.find((s) => s.id === fragment)?.id;
    if (!section) return;
    this.active.set(section);
    const element = this.document.getElementById(section);
    element?.scrollIntoView?.({ block: 'start' });
    if (!arrival) return;
    const missing = this.settings()?.missing.find((item) => MISSING_SECTION[item] === section);
    if (!missing) return;
    const target =
      missing === 'service'
        ? this.document.querySelector<HTMLElement>('pm-services-table .add button')
        : this.document.getElementById(fieldId(missing));
    target?.focus();
  }

  /** Rubrique en vue au défilement : la dernière dont le titre a passé le haut de la fenêtre. */
  private spy(): void {
    const view = this.document.defaultView;
    if (!view) return;
    let current: SettingsSection = this.sections[0].id;
    for (const section of this.sections) {
      const element = this.document.getElementById(section.id);
      if (element && element.getBoundingClientRect().top <= 96) current = section.id;
    }
    // Au bas de la page, la dernière rubrique, dont le titre ne peut plus passer le haut.
    const bottom =
      view.scrollY > 0 &&
      view.innerHeight + view.scrollY >= this.document.documentElement.scrollHeight - 2;
    this.active.set(bottom ? this.sections[this.sections.length - 1].id : current);
  }
}

function regimeLabel(regime: VatRegime): string {
  switch (regime) {
    case 'health_exempt':
      return $localize`:Régime de TVA exonéré (soins à la personne)@@billing.vat.healthExempt:Exonérée, soins à la personne`;
    case 'franchise':
      return $localize`:Régime de TVA franchise en base@@billing.vat.franchise:Franchise en base`;
    case 'liable':
      return $localize`:Régime de TVA assujetti@@billing.vat.liable:Assujettie à la TVA`;
  }
}

/** La mention (texte de l'API, en français) entre guillemets. */
function mentionDescription(mention: string): string {
  return $localize`:Description d'une carte de régime de TVA, la mention portée sur les factures@@billing.settings.vat.mention:Mention : « ${mention}:mention: ».`;
}

function liableDescription(): string {
  return $localize`:Description de la carte du régime de TVA assujetti@@billing.settings.vat.liableDescription:Les factures détaillent le hors taxes, la TVA et le toutes taxes. Taux et numéro de TVA à renseigner.`;
}

function unsavedMessage(changes: readonly string[], locale: string): string | null {
  if (changes.length === 0) return null;
  const list = joinLabels(changes, locale);
  return $localize`:Barre d'enregistrement des réglages de facturation, champs modifiés@@billing.settings.unsaved:Modifications non enregistrées : ${list}:fields:`;
}

function suffixOf(settings: BillingSettings | null, kind: 'invoice' | 'creditNote'): string {
  if (!settings) return '';
  const { numbering } = settings;
  return kind === 'invoice'
    ? numberSuffix(numbering.invoicePrefix, numbering.nextInvoiceNumber)
    : numberSuffix(numbering.creditNotePrefix, numbering.nextCreditNoteNumber);
}

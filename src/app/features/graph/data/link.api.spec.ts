import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideApiClient } from '../../../core/auth';
import { LinkApi, toLinkType } from './link.api';

/** Vue du catalogue telle que le serveur la rend (LinkTypeView). */
type View = Parameters<typeof toLinkType>[0];

describe('LinkApi · toLinkType (Q78, plus de booléen english)', () => {
  const view = {
    code: 'triggers',
    directed: true,
    labelFr: 'déclenche',
    labelEn: 'triggers',
    inverseLabelFr: 'déclenché par',
    inverseLabelEn: 'triggered by',
    allowedSourceTypes: ['event', 'bogus'],
    allowedTargetTypes: ['feeling'],
    lineStyle: 'solid',
  } as View;

  it('français : verbes du catalogue en français', () => {
    expect(toLinkType(view, 'fr')).toEqual({
      code: 'triggers',
      directed: true,
      label: 'déclenche',
      inverseLabel: 'déclenché par',
      sources: ['event'],
      targets: ['feeling'],
      lineStyle: 'solid',
    });
  });

  it('anglais : verbes anglais, sinon français', () => {
    expect(toLinkType(view, 'en')).toMatchObject({
      label: 'triggers',
      inverseLabel: 'triggered by',
    });
    expect(
      toLinkType({ ...view, labelEn: undefined, inverseLabelEn: undefined }, 'en'),
    ).toMatchObject({ label: 'déclenche', inverseLabel: 'déclenché par' });
  });

  it('arabe : le français tant que le catalogue n’a pas de libellé arabe (contrat 0.16.0)', () => {
    expect(toLinkType(view, 'ar')).toMatchObject({
      label: 'déclenche',
      inverseLabel: 'déclenché par',
    });
  });

  it('M16-25 : arabe, labelAr et inverseLabelAr s’ils existent ; vides ou absents, le français', () => {
    const arabic = { ...view, labelAr: 'يُثير', inverseLabelAr: 'يُثيره' } as View;
    expect(toLinkType(arabic, 'ar')).toMatchObject({ label: 'يُثير', inverseLabel: 'يُثيره' });
    expect(toLinkType({ ...arabic, labelAr: '', inverseLabelAr: '' }, 'ar')).toMatchObject({
      label: 'déclenche',
      inverseLabel: 'déclenché par',
    });
    expect(toLinkType({ ...view, inverseLabelAr: 'يُثيره' }, 'ar')).toMatchObject({
      label: 'déclenche',
      inverseLabel: 'يُثيره',
    });
  });

  it('M16-25 : français et anglais inchangés par la présence de libellés arabes', () => {
    const arabic = { ...view, labelAr: 'يُثير', inverseLabelAr: 'يُثيره' } as View;
    expect(toLinkType(arabic, 'fr')).toEqual(toLinkType(view, 'fr'));
    expect(toLinkType(arabic, 'en')).toEqual(toLinkType(view, 'en'));
  });

  it('sans verbe inverse (lien symétrique) : null ; sans libellé : le code', () => {
    const symmetric = {
      code: 'co_occurs',
      directed: false,
      allowedSourceTypes: [],
      allowedTargetTypes: [],
    } as View;
    expect(toLinkType(symmetric, 'fr')).toMatchObject({
      label: 'co_occurs',
      inverseLabel: null,
      directed: false,
    });
    expect(toLinkType(symmetric, 'en')).toMatchObject({ label: 'co_occurs', inverseLabel: null });
  });
});

// Le client généré n'est importé que par link.api.ts : ici, on observe les requêtes HTTP réelles.
describe('LinkApi · catalogue des types de liens (G Q85, contrat 0.19.0)', () => {
  function setup() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApiClient(),
        { provide: LOCALE_ID, useValue: 'fr' },
      ],
    });
    return { api: TestBed.inject(LinkApi), http: TestBed.inject(HttpTestingController) };
  }

  const view = (code: string, labelFr: string, lineStyle: string, directed = true) => ({
    code,
    labelFr,
    directed,
    lineStyle,
    allowedSourceTypes: ['feeling'],
    allowedTargetTypes: ['event'],
  });

  it('linkTypes : GET /api/vocabulary/link-types sans paramètre, l’ordre du serveur est gardé', async () => {
    const { api, http } = setup();
    const pending = api.linkTypes();
    const request = http.expectOne('/api/vocabulary/link-types');
    expect(request.request.params.keys()).toEqual([]);
    request.flush([
      view('triggers', 'déclenche', 'solid'),
      view('treats', 'traite', 'double'),
      view('worsens', 'aggrave', 'long_dash'),
      view('relieves', 'soulage', 'short_dash'),
      view('co_occurs', 'lié à', 'dotted', false),
    ]);
    const list = await pending;
    expect(list.map((type) => type.code)).toEqual([
      'triggers',
      'treats',
      'worsens',
      'relieves',
      'co_occurs',
    ]);
    expect(list[4]).toMatchObject({ label: 'lié à', directed: false, lineStyle: 'dotted' });
    http.verify();
  });

  it('retiredLinkTypes : GET …/link-types?retired=true, libellé et trait des liens anciens', async () => {
    const { api, http } = setup();
    const pending = api.retiredLinkTypes();
    const request = http.expectOne((req) => req.url === '/api/vocabulary/link-types');
    expect(request.request.params.get('retired')).toBe('true');
    request.flush([
      view('caused_by', 'est causé par', 'solid'),
      view('follows', 'fait suite à', 'thin'),
      view('part_of', 'fait partie de', 'thin'),
    ]);
    expect((await pending).map((type) => [type.code, type.label, type.lineStyle])).toEqual([
      ['caused_by', 'est causé par', 'solid'],
      ['follows', 'fait suite à', 'thin'],
      ['part_of', 'fait partie de', 'thin'],
    ]);
    http.verify();
  });
});

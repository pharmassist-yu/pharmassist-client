import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AllergyAssessmentContractError,
  AllergyAssessmentNotAssessedError,
  buildProductVerificationSummary,
  CHECK_CODE_DESCRIPTIONS,
  NOT_ASSESSED_REASON_DESCRIPTIONS,
  NOT_CHECKED_SCOPE_DESCRIPTIONS,
  parseAllergyAssessmentResponse,
} from '../src/services/allergyAssessmentContract.ts';

process.env.EXPO_PUBLIC_API_URL ||= 'https://api.pharmassist.test';

const {
  ALLERGY_ASSESSMENT_ENDPOINT,
  AllergyAssessmentAbortedError,
  AllergyAssessmentError,
  requestLimitedAllergyAssessment,
} = await import('../src/services/allergyAssessment.ts');

const {
  createProductVerificationController,
  getBoundAssessmentResult,
  productVerificationReducer,
} = await import('../src/services/productVerificationWorkflow.ts');

const {
  buildAssessmentResultViewModel,
  EMPTY_ASSESSMENT_SOURCES_NOTICE,
  getVerificationErrorActionPlan,
  MATCH_EMPTY_SOURCES_NOTICE,
  PARTIAL_INCOMPLETE_BADGE_LABEL,
  shouldShowVerificationWarningBanner,
} = await import('../src/services/productVerificationPresentation.ts');

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const ALL_NOT_CHECKED_CODES = [
  'EXCIPIENTS',
  'INTERACTIONS',
  'EQUIVALENTS',
  'DOSE',
  'CROSS_REACTIVITY',
];

const SAMPLE_NOTICE = {
  code: 'INFORMATIONAL_USE_ONLY',
  version: 'draft-1',
  approved: false,
  text: 'Bu sonuç yalnızca bilgilendirme amaçlıdır ve hekim ya da eczacı değerlendirmesinin yerine geçmez.',
};

const SAMPLE_KUB_SOURCE = {
  sourceId: '31',
  documentType: 'KÜB',
  title: 'Sentetik KÜB Belgesi',
  url: 'https://www.titck.gov.tr/kub/42',
  section: '4.3',
};

function createSampleMedication(overrides = {}) {
  return {
    id: '42',
    name: 'AUGMENTİN-BID 875/125 mg Film Kaplı Tablet',
    verificationStatus: 'verified',
    fieldVerification: {
      name: 'verified',
      pharmaceuticalForm: 'verified',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [
      { name: 'Amoksisilin', strength: '875 mg', verificationStatus: 'verified' },
      { name: 'Klavulanik Asit', strength: '125 mg', verificationStatus: 'verified' },
    ],
    pharmaceuticalForm: 'Film Kaplı Tablet',
    routeOfAdministration: 'Ağızdan (Oral)',
    overview: 'Bakteriyel enfeksiyonlarda kullanılır.',
    dosage: {
      commonDose: '1 tablet',
      frequency: '12 saatte bir',
      maxDailyDose: '2 tablet',
    },
    commonSideEffects: null,
    precautions: null,
    tags: [],
    sources: [],
    ...overrides,
  };
}

function createWireWarning(overrides = {}) {
  const sourceStatus = overrides.sourceStatus ?? 'CURRENT_KUB';
  const defaultSource = sourceStatus === 'CURRENT_KUB' ? SAMPLE_KUB_SOURCE : null;
  const defaultMessage =
    sourceStatus === 'CURRENT_KUB'
      ? 'Bu ürün, profilinizde alerji olarak kayıtlı bir etken maddeyi içeriyor. Bu etken madde, ürünün güncel KÜB (Kısa Ürün Bilgisi) belgesinde yer alıyor.'
      : 'Bu ürün, katalog kaydına göre profilinizde alerji olarak kayıtlı bir etken maddeyi içeriyor. Bu etken madde için güncel KÜB (Kısa Ürün Bilgisi) kaynağı bulunamadı; eşleşme kaynakla doğrulanmadı ve değerlendirme eksik kaldı.';

  return {
    riskType: 'ACTIVE_INGREDIENT_ALLERGY',
    allergyIngredientId: '9',
    componentIngredientId: '9',
    ingredientName: 'Amoksisilin',
    matchBasis: 'SAME_INGREDIENT',
    componentVerification: 'VERIFIED',
    allergyRetired: false,
    source: defaultSource,
    sourceStatus,
    message: defaultMessage,
    ...overrides,
  };
}

function createWireResponse(overrides = {}) {
  return {
    assessmentStatus: 'COMPLETE',
    reason: null,
    medication: {
      id: '42',
      name: 'AUGMENTİN-BID 875/125 mg Film Kaplı Tablet',
      catalogStatus: 'VERIFIED',
    },
    warnings: [],
    unavailableChecks: [],
    checkedScope: {
      datasetVersionId: 'ds-2026-05',
      allergyListStatus: 'PRESENT',
      checkedAllergyIngredientIds: ['9'],
      checkedComponents: [
        {
          ingredientId: '8',
          name: 'Parasetamol',
          verification: 'VERIFIED',
          sourceId: '31',
        },
      ],
      matchBasis: ['SAME_INGREDIENT'],
      notChecked: ALL_NOT_CHECKED_CODES,
    },
    noMatch: {
      basis: 'NO_MATCHING_INGREDIENT',
      message:
        'Profilinizde kayıtlı etken madde alerjileri ile bu ürünün kontrol edilen etken maddeleri arasında aynı etken madde bulunmadı.',
    },
    notice: SAMPLE_NOTICE,
    ...overrides,
  };
}

function createBoundResult(overrides = {}) {
  const productId = overrides.productId ?? '42';
  const accountId = overrides.accountId ?? 'user-a';
  const parsed = parseAllergyAssessmentResponse(
    createWireResponse({
      medication: {
        id: productId,
        name: 'Sentetik İlaç',
        catalogStatus: 'VERIFIED',
      },
    }),
    productId,
  );
  return {
    ...parsed,
    accountId,
    ...overrides,
  };
}

function createMockJsonResponse(status, body) {
  const textBody = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'Content-Type': 'application/json' }),
    text: async () => textBody,
  };
}

const ACCOUNT_A = { accountId: 'user-a', sessionId: 1 };
const ACCOUNT_B = { accountId: 'user-b', sessionId: 2 };

// 1. Pre-confirmation summary extracts 5 mandatory concepts, binds strength per ingredient
//    (never mixing dosage.commonDose), and surfaces explicit gaps for missing/unverified fields.
test('1. buildProductVerificationSummary extracts 5 mandatory concepts and flags missing/unverified gaps without using dosage.commonDose', () => {
  const fullSummary = buildProductVerificationSummary(createSampleMedication());

  assert.equal(fullSummary.name, 'AUGMENTİN-BID 875/125 mg Film Kaplı Tablet');
  assert.equal(fullSummary.nameVerificationStatus, 'verified');
  assert.equal(fullSummary.activeIngredients.length, 2);
  assert.deepEqual(fullSummary.activeIngredients[0], {
    name: 'Amoksisilin',
    strength: '875 mg',
    strengthStatus: 'present',
    verificationStatus: 'verified',
  });
  assert.equal(fullSummary.strengthSummary.status, 'complete');
  assert.deepEqual(fullSummary.strengthSummary.items, [
    { ingredientName: 'Amoksisilin', strength: '875 mg' },
    { ingredientName: 'Klavulanik Asit', strength: '125 mg' },
  ]);
  assert.equal(fullSummary.pharmaceuticalForm, 'Film Kaplı Tablet');
  assert.equal(fullSummary.routeOfAdministration, 'Ağızdan (Oral)');
  assert.equal(fullSummary.hasGaps, false);
  assert.deepEqual(fullSummary.gaps, []);

  // Ingredient present with strength: null, while dosage.commonDose IS populated ('500 mg tablet')
  const gappedMedication = createSampleMedication({
    verificationStatus: 'unverified',
    fieldVerification: {
      name: 'unverified',
      pharmaceuticalForm: 'missing',
      routeOfAdministration: 'verified',
    },
    activeIngredients: [{ name: 'Parasetamol', strength: null, verificationStatus: 'unverified' }],
    pharmaceuticalForm: null,
    routeOfAdministration: null, // missing value must never be treated as verified
    dosage: {
      commonDose: '500 mg (1 tablet)',
      frequency: 'Günde 3 kez',
      maxDailyDose: '4000 mg',
    },
  });

  const gappedSummary = buildProductVerificationSummary(gappedMedication);

  assert.equal(gappedSummary.activeIngredients[0].strength, null);
  assert.equal(gappedSummary.activeIngredients[0].strengthStatus, 'missing');
  assert.equal(gappedSummary.strengthSummary.status, 'missing');
  assert.equal(gappedSummary.strengthSummary.displayText, null);
  assert.equal(gappedSummary.routeOfAdministrationVerificationStatus, 'missing');
  assert.equal(gappedSummary.hasGaps, true);

  assert.ok(
    gappedSummary.gaps.some((g) => g.field === 'name' && g.kind === 'unverified'),
    'expected unverified gap for name',
  );
  assert.ok(
    gappedSummary.gaps.some(
      (g) =>
        g.field === 'activeIngredients' &&
        g.kind === 'unverified' &&
        g.ingredientName === 'Parasetamol',
    ),
    'expected unverified gap for active ingredient',
  );
  assert.ok(
    gappedSummary.gaps.some(
      (g) => g.field === 'strength' && g.kind === 'missing' && g.ingredientName === 'Parasetamol',
    ),
    'expected explicit missing gap for strength even though dosage.commonDose exists',
  );
  assert.ok(
    gappedSummary.gaps.some((g) => g.field === 'pharmaceuticalForm' && g.kind === 'missing'),
    'expected missing gap for pharmaceuticalForm',
  );
  assert.ok(
    gappedSummary.gaps.some((g) => g.field === 'routeOfAdministration' && g.kind === 'missing'),
    'expected missing gap for routeOfAdministration',
  );

  // Empty activeIngredients produces explicit gaps for both activeIngredients and strength
  const emptyIngredientsSummary = buildProductVerificationSummary(
    createSampleMedication({ activeIngredients: [] }),
  );
  assert.equal(emptyIngredientsSummary.strengthSummary.status, 'missing');
  assert.ok(
    emptyIngredientsSummary.gaps.some(
      (g) => g.field === 'activeIngredients' && g.kind === 'missing',
    ),
  );
  assert.ok(
    emptyIngredientsSummary.gaps.some((g) => g.field === 'strength' && g.kind === 'missing'),
  );
});

// 2. Reject triggers 0 assessment calls.
test('2. reject transitions to rejected and invokes assessment service 0 times', async () => {
  let callCount = 0;
  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async () => {
      callCount += 1;
      return createBoundResult();
    },
  });

  controller.selectProduct('42');
  assert.equal(controller.getState().phase, 'pending_confirmation');

  controller.reject();
  assert.equal(controller.getState().phase, 'rejected');
  assert.equal(controller.getState().result, null);
  assert.equal(callCount, 0);

  // Calling confirm while rejected must remain a no-op (0 calls)
  await controller.confirm();
  assert.equal(controller.getState().phase, 'rejected');
  assert.equal(callCount, 0);
});

// 3. Switching to another product (selectProduct) or cancel invokes assessment service 0 times.
test('3. selectProduct switch and cancel invoke assessment service 0 times', () => {
  let callCount = 0;
  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async () => {
      callCount += 1;
      return createBoundResult();
    },
  });

  controller.selectProduct('42');
  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '42');

  controller.selectProduct('99');
  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '99');

  controller.cancel();
  assert.equal(controller.getState().phase, 'idle');
  assert.equal(controller.getState().productId, null);
  assert.equal(callCount, 0);
});

// 4. Confirm calls assessment service once with only the selected productId and confirmed: true.
//    Also verify requestLimitedAllergyAssessment rejects confirmed !== true without calling fetch.
test('4. confirm sends exactly one call with selected productId and confirmed: true, and unconfirmed direct calls are blocked', async () => {
  const calls = [];
  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async (input) => {
      calls.push(input);
      return createBoundResult({ productId: input.productId, accountId: input.accountId });
    },
  });

  controller.selectProduct('42');
  await controller.confirm();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].productId, '42');
  assert.equal(calls[0].accountId, 'user-a');
  assert.equal(calls[0].confirmed, true);
  assert.equal(controller.getState().phase, 'result');
  const bound = controller.getBoundResult(ACCOUNT_A, '42');
  assert.equal(bound?.accountId, 'user-a');
  assert.equal(bound?.productId, '42');
  assert.equal(bound?.outcome, 'no_match_found');

  // Direct defensive invariant on requestLimitedAllergyAssessment
  await assert.rejects(
    () =>
      requestLimitedAllergyAssessment({
        productId: '42',
        accountId: 'user-a',
        confirmed: false,
      }),
    (error) => error instanceof AllergyAssessmentError && error.code === 'CONFIRMATION_REQUIRED',
  );
});

// 5. Switching product while request is in-flight aborts the previous signal and discards late response.
test('5. switching product mid-flight aborts previous signal and discards late stale response', async () => {
  const deferredA = createDeferred();
  let signalA = null;
  let callCount = 0;

  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: (input) => {
      callCount += 1;
      signalA = input.signal;
      return deferredA.promise;
    },
  });

  controller.selectProduct('42');
  const confirmPromise = controller.confirm();

  assert.equal(controller.getState().phase, 'assessing');
  assert.equal(callCount, 1);
  assert.equal(signalA?.aborted, false);

  const staleSeq = controller.getState().requestSeq;

  controller.selectProduct('99');
  assert.equal(signalA?.aborted, true);
  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '99');

  deferredA.resolve(createBoundResult({ productId: '42', accountId: 'user-a' }));
  await confirmPromise;

  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '99');
  assert.equal(controller.getState().result, null);
  assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
  assert.equal(controller.getBoundResult(ACCOUNT_A, '99'), null);

  const afterDirectStale = productVerificationReducer(controller.getState(), {
    type: 'ASSESSMENT_SUCCEEDED',
    requestSeq: staleSeq,
    accountId: ACCOUNT_A.accountId,
    sessionId: ACCOUNT_A.sessionId,
    productId: '42',
    result: createBoundResult({ productId: '42', accountId: 'user-a' }),
  });
  assert.equal(afterDirectStale.phase, 'pending_confirmation');
  assert.equal(afterDirectStale.result, null);
});

// 6. Rejecting or cancelling mid-flight aborts the request and discards late response.
test('6. rejecting or cancelling mid-flight aborts request and discards late response', async () => {
  const deferredReject = createDeferred();
  let rejectSignal = null;
  const controller1 = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: (input) => {
      rejectSignal = input.signal;
      return deferredReject.promise;
    },
  });

  controller1.selectProduct('42');
  const p1 = controller1.confirm();
  controller1.reject();

  assert.equal(rejectSignal?.aborted, true);
  assert.equal(controller1.getState().phase, 'rejected');

  deferredReject.resolve(createBoundResult({ productId: '42', accountId: 'user-a' }));
  await p1;

  assert.equal(controller1.getState().phase, 'rejected');
  assert.equal(controller1.getState().result, null);

  const deferredCancel = createDeferred();
  let cancelSignal = null;
  const controller2 = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: (input) => {
      cancelSignal = input.signal;
      return deferredCancel.promise;
    },
  });

  controller2.selectProduct('42');
  const p2 = controller2.confirm();
  controller2.cancel();

  assert.equal(cancelSignal?.aborted, true);
  assert.equal(controller2.getState().phase, 'idle');

  deferredCancel.resolve(createBoundResult({ productId: '42', accountId: 'user-a' }));
  await p2;

  assert.equal(controller2.getState().phase, 'idle');
  assert.equal(controller2.getState().result, null);
});

// 7. Account change / sessionId change / logout aborts in-flight request, clears prior result,
//    and getBoundAssessmentResult never leaks a result to another account.
test('7. account/session change or logout aborts in-flight request, clears results, and blocks cross-account visibility', async () => {
  const deferredInFlight = createDeferred();
  let inFlightSignal = null;

  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: (input) => {
      inFlightSignal = input.signal;
      return deferredInFlight.promise;
    },
  });

  controller.selectProduct('42');
  const pending = controller.confirm();
  assert.equal(inFlightSignal?.aborted, false);

  controller.syncAccount(ACCOUNT_B);
  assert.equal(inFlightSignal?.aborted, true);
  assert.equal(controller.getState().phase, 'idle');
  assert.equal(controller.getState().accountId, 'user-b');
  assert.equal(controller.getState().sessionId, 2);

  deferredInFlight.resolve(createBoundResult({ productId: '42', accountId: 'user-a' }));
  await pending;
  assert.equal(controller.getState().result, null);

  const controller2 = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async (input) =>
      createBoundResult({ productId: input.productId, accountId: input.accountId }),
  });

  controller2.selectProduct('42');
  await controller2.confirm();
  const stateWithResult = controller2.getState();
  assert.equal(stateWithResult.phase, 'result');

  const visibleResult = getBoundAssessmentResult(stateWithResult, ACCOUNT_A, '42');
  assert.equal(visibleResult?.accountId, 'user-a');
  assert.equal(visibleResult?.productId, '42');
  assert.equal(visibleResult?.outcome, 'no_match_found');

  assert.equal(getBoundAssessmentResult(stateWithResult, ACCOUNT_B, '42'), null);
  assert.equal(
    getBoundAssessmentResult(stateWithResult, { accountId: 'user-a', sessionId: 99 }, '42'),
    null,
  );
  assert.equal(getBoundAssessmentResult(stateWithResult, null, '42'), null);
  assert.equal(getBoundAssessmentResult(stateWithResult, ACCOUNT_A, '99'), null);

  controller2.syncAccount(null);
  assert.equal(controller2.getState().phase, 'idle');
  assert.equal(controller2.getState().result, null);
  assert.equal(controller2.getState().accountId, null);
});

// 8. S6-08 Request verification: exact endpoint, POST, CSRF/credentials, body strictly { medicationId, confirmed: true }.
test('8. requestLimitedAllergyAssessment sends POST to S6-08 endpoint with strict body { medicationId, confirmed: true }', async () => {
  const originalFetch = globalThis.fetch;
  const captured = [];

  try {
    globalThis.fetch = async (url, init) => {
      captured.push({ url: String(url), init });
      return createMockJsonResponse(200, createWireResponse());
    };

    const result = await requestLimitedAllergyAssessment({
      productId: '42',
      accountId: 'user-a',
      confirmed: true,
    });

    assert.equal(captured.length, 1);
    assert.equal(
      captured[0].url,
      `${process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '')}${ALLERGY_ASSESSMENT_ENDPOINT}`,
    );
    assert.equal(
      ALLERGY_ASSESSMENT_ENDPOINT,
      '/api/v1/profile/risk-assessment/active-ingredient-allergy',
    );
    assert.equal(captured[0].init.method, 'POST');
    assert.equal(captured[0].init.credentials, 'include');

    const parsedBody = JSON.parse(captured[0].init.body);
    assert.deepEqual(Object.keys(parsedBody).sort(), ['confirmed', 'medicationId']);
    assert.deepEqual(parsedBody, { medicationId: '42', confirmed: true });

    assert.equal(result.productId, '42');
    assert.equal(result.accountId, 'user-a');
    assert.equal(result.outcome, 'no_match_found');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 9. Failed request transitions to error state, and retry increments requestSeq by 1 and reaches result.
test('9. failed request enters error state and retry increments requestSeq to reach result', async () => {
  let attempt = 0;
  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async (input) => {
      attempt += 1;
      if (attempt === 1) {
        throw new AllergyAssessmentError('Temporary outage', {
          code: 'SERVICE_UNAVAILABLE',
          status: 503,
          retryable: true,
          userMessage: 'Geçici servis hatası.',
        });
      }
      return createBoundResult({
        productId: input.productId,
        accountId: input.accountId,
        outcome: 'match_found',
        matchedAllergens: ['Penisilin'],
      });
    },
  });

  controller.selectProduct('42');
  await controller.confirm();

  const errorState = controller.getState();
  assert.equal(errorState.phase, 'error');
  assert.equal(errorState.error?.retryable, true);
  assert.equal(errorState.error?.message, 'Geçici servis hatası.');
  const failedSeq = errorState.requestSeq;

  await controller.retry();

  const successState = controller.getState();
  assert.equal(successState.phase, 'result');
  assert.equal(successState.requestSeq, failedSeq + 1);
  assert.equal(successState.result?.outcome, 'match_found');
  assert.deepEqual(successState.result?.matchedAllergens, ['Penisilin']);
  assert.equal(attempt, 2);
});

// 10. Happy-path product switch after result: Product A result -> selectProduct(B) clears A
//     and enters pending_confirmation(B) -> confirm calls only B and produces B result.
test('10. happy-path product switch after result clears Product A and confirms Product B cleanly', async () => {
  const calledProductIds = [];
  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async (input) => {
      calledProductIds.push(input.productId);
      return createBoundResult({
        productId: input.productId,
        accountId: input.accountId,
        outcome: input.productId === '101' ? 'match_found' : 'no_match_found',
        matchedAllergens: input.productId === '101' ? ['Amoksisilin'] : [],
      });
    },
  });

  controller.selectProduct('101');
  await controller.confirm();
  assert.equal(controller.getState().phase, 'result');
  assert.equal(controller.getBoundResult(ACCOUNT_A, '101')?.outcome, 'match_found');

  controller.selectProduct('202');
  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '202');
  assert.equal(controller.getState().result, null);
  assert.equal(controller.getBoundResult(ACCOUNT_A, '101'), null);
  assert.deepEqual(calledProductIds, ['101']);

  await controller.confirm();
  assert.equal(controller.getState().phase, 'result');
  assert.equal(controller.getBoundResult(ACCOUNT_A, '202')?.outcome, 'no_match_found');
  assert.equal(controller.getBoundResult(ACCOUNT_A, '101'), null);
  assert.deepEqual(calledProductIds, ['101', '202']);
});

// 11. Double-tap confirm while assessing does not start a second request or bump requestSeq.
test('11. double-tap confirm while assessing is idempotent and does not fire a second request', async () => {
  const deferred = createDeferred();
  let callCount = 0;

  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: () => {
      callCount += 1;
      return deferred.promise;
    },
  });

  controller.selectProduct('42');
  const firstConfirm = controller.confirm();
  const assessingSeq = controller.getState().requestSeq;

  assert.equal(controller.getState().phase, 'assessing');
  assert.equal(callCount, 1);

  await controller.confirm();
  assert.equal(callCount, 1);
  assert.equal(controller.getState().requestSeq, assessingSeq);
  assert.equal(controller.getState().phase, 'assessing');

  deferred.resolve(createBoundResult({ productId: '42', accountId: 'user-a' }));
  await firstConfirm;

  assert.equal(controller.getState().phase, 'result');
  assert.equal(callCount, 1);
});

// 12. Non-retryable errors block both retry() and confirm(), and retry() outside error phase is a no-op.
test('12. retryable: false errors reject retry/confirm and retry outside error phase is a no-op', async () => {
  let callCount = 0;
  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async () => {
      callCount += 1;
      throw new AllergyAssessmentError('Unauthorized', {
        code: 'UNAUTHORIZED',
        status: 401,
        retryable: false,
        userMessage: 'Oturum doğrulaması başarısız oldu. Lütfen yeniden giriş yapın.',
      });
    },
  });

  await controller.retry();
  assert.equal(callCount, 0);
  assert.equal(controller.getState().phase, 'idle');

  controller.selectProduct('42');
  await controller.retry();
  assert.equal(callCount, 0);
  assert.equal(controller.getState().phase, 'pending_confirmation');

  await controller.confirm();
  assert.equal(callCount, 1);
  assert.equal(controller.getState().phase, 'error');
  assert.equal(controller.getState().error?.retryable, false);
  const errorSeq = controller.getState().requestSeq;

  await controller.retry();
  await controller.confirm();
  assert.equal(callCount, 1);
  assert.equal(controller.getState().phase, 'error');
  assert.equal(controller.getState().requestSeq, errorSeq);

  controller.reject();
  await controller.retry();
  assert.equal(callCount, 1);
  assert.equal(controller.getState().phase, 'rejected');

  let okCalls = 0;
  const okController = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async (input) => {
      okCalls += 1;
      return createBoundResult({ productId: input.productId, accountId: input.accountId });
    },
  });
  okController.selectProduct('42');
  await okController.confirm();
  assert.equal(okController.getState().phase, 'result');
  await okController.retry();
  assert.equal(okCalls, 1);
  assert.equal(okController.getState().phase, 'result');
});

// 13. Logout (syncAccount(null)) while assessing aborts in-flight request and discards late response.
test('13. syncAccount(null) during assessing aborts in-flight request and discards late response', async () => {
  const deferred = createDeferred();
  let signal = null;

  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: (input) => {
      signal = input.signal;
      return deferred.promise;
    },
  });

  controller.selectProduct('42');
  const pending = controller.confirm();
  assert.equal(controller.getState().phase, 'assessing');
  assert.equal(signal?.aborted, false);

  controller.syncAccount(null);
  assert.equal(signal?.aborted, true);
  assert.equal(controller.getState().phase, 'idle');
  assert.equal(controller.getState().accountId, null);
  assert.equal(controller.getState().sessionId, null);
  assert.equal(controller.getState().productId, null);

  deferred.resolve(createBoundResult({ productId: '42', accountId: 'user-a' }));
  await pending;

  assert.equal(controller.getState().phase, 'idle');
  assert.equal(controller.getState().result, null);
  assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
});

// 14. Re-selecting the same product while assessing aborts in-flight request and returns to pending_confirmation.
test('14. selectProduct with the same productId during assessing aborts in-flight request and returns to pending_confirmation', async () => {
  const deferred = createDeferred();
  let signal = null;

  const controller = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: (input) => {
      signal = input.signal;
      return deferred.promise;
    },
  });

  controller.selectProduct('42', ACCOUNT_A);
  const pending = controller.confirm();

  assert.equal(controller.getState().phase, 'assessing');
  assert.equal(signal?.aborted, false);

  controller.selectProduct('42', ACCOUNT_A);
  assert.equal(signal?.aborted, true);
  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '42');
  assert.equal(controller.getState().result, null);

  deferred.resolve(createBoundResult({ productId: '42', accountId: 'user-a' }));
  await pending;

  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().result, null);
  assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
});

// 15. S6-08 COMPLETE + warnings (CURRENT_KUB): deduplicates shared sourceId, complete match_found, not partially incomplete.
test('15. COMPLETE + warnings deduplicates shared sourceId and renders complete match_found with mandatory scope & disclaimer', () => {
  const sharedSource = {
    sourceId: '31',
    documentType: 'KÜB',
    title: 'AUGMENTİN Güncel KÜB',
    url: 'https://www.titck.gov.tr/kub/42',
    section: '4.3',
  };

  const parsed = parseAllergyAssessmentResponse(
    createWireResponse({
      assessmentStatus: 'COMPLETE',
      warnings: [
        createWireWarning({
          allergyIngredientId: '9',
          componentIngredientId: '9',
          ingredientName: 'Amoksisilin',
          source: sharedSource,
        }),
        createWireWarning({
          allergyIngredientId: '10',
          componentIngredientId: '10',
          ingredientName: 'Klavulanik Asit',
          source: sharedSource,
        }),
      ],
      unavailableChecks: [],
      noMatch: null,
    }),
    '42',
  );

  assert.equal(parsed.outcome, 'match_found');
  assert.equal(parsed.assessmentStatus, 'complete');
  assert.equal(parsed.sources.length, 1);
  assert.equal(parsed.sources[0].id, '31');
  assert.deepEqual(parsed.matchedAllergens, ['Amoksisilin', 'Klavulanik Asit']);
  assert.equal(parsed.disclaimer, SAMPLE_NOTICE.text);
  assert.equal(parsed.notCheckedScope.length, 5);

  const viewModel = buildAssessmentResultViewModel({ ...parsed, accountId: 'user-a' });
  assert.equal(viewModel.outcomeMeta.tone, 'danger');
  assert.equal(viewModel.isPartiallyIncomplete, false);
  assert.equal(viewModel.partialIncompleteBadgeLabel, null);
  assert.equal(viewModel.notCheckedScopeItems.length, 5);
  assert.equal(viewModel.disclaimer, SAMPLE_NOTICE.text);
  assert.equal(viewModel.hasSources, true);
  assert.equal(viewModel.emptySourcesNotice, null);
});

// 16. S6-08 INCOMPLETE + warnings (CURRENT_KUB_NOT_FOUND + COMPONENT_SOURCE_MISSING):
//     preserves match_found clinical priority and marks partially incomplete.
test('16. INCOMPLETE + warnings preserves match_found, sets isPartiallyIncomplete, and lists unavailableCheckMessages', () => {
  const parsed = parseAllergyAssessmentResponse(
    createWireResponse({
      assessmentStatus: 'INCOMPLETE',
      warnings: [
        createWireWarning({
          allergyIngredientId: '9',
          componentIngredientId: '9',
          ingredientName: 'Amoksisilin',
          source: null,
          sourceStatus: 'CURRENT_KUB_NOT_FOUND',
        }),
      ],
      unavailableChecks: [
        {
          code: 'COMPONENT_SOURCE_MISSING',
          ingredientIds: ['9'],
          pairs: [],
        },
      ],
      noMatch: null,
    }),
    '42',
  );

  assert.equal(parsed.outcome, 'match_found');
  assert.equal(parsed.assessmentStatus, 'incomplete');
  assert.equal(parsed.sources.length, 0);
  assert.deepEqual(parsed.reasonCodes, ['COMPONENT_SOURCE_MISSING']);

  const viewModel = buildAssessmentResultViewModel({ ...parsed, accountId: 'user-a' });
  assert.equal(viewModel.outcomeMeta.tone, 'danger');
  assert.equal(viewModel.isPartiallyIncomplete, true);
  assert.equal(viewModel.partialIncompleteBadgeLabel, PARTIAL_INCOMPLETE_BADGE_LABEL);
  assert.equal(viewModel.partialIncompleteBadgeLabel, 'Değerlendirme Kısmen Eksik');
  assert.deepEqual(viewModel.unavailableCheckMessages, [
    CHECK_CODE_DESCRIPTIONS.COMPONENT_SOURCE_MISSING,
  ]);
  assert.equal(viewModel.warnings[0].isSourceMissing, true);
  assert.equal(viewModel.emptySourcesNotice, MATCH_EMPTY_SOURCES_NOTICE);
  assert.equal(viewModel.notCheckedScopeItems.length, 5);
  assert.equal(viewModel.disclaimer, SAMPLE_NOTICE.text);
});

// 17. S6-08 INCOMPLETE + warnings: [] + unavailableChecks: outcome incomplete without false reassurance.
test('17. INCOMPLETE without warnings produces incomplete outcome with honest non-reassuring copy and mandatory scope/disclaimer', () => {
  const parsed = parseAllergyAssessmentResponse(
    createWireResponse({
      assessmentStatus: 'INCOMPLETE',
      warnings: [],
      unavailableChecks: [
        { code: 'PRODUCT_RECORD_NOT_VERIFIED', ingredientIds: [], pairs: [] },
        { code: 'ALLERGY_LIST_NOT_RECORDED', ingredientIds: [], pairs: [] },
      ],
      noMatch: null,
    }),
    '42',
  );

  assert.equal(parsed.outcome, 'incomplete');
  assert.equal(parsed.assessmentStatus, 'incomplete');
  assert.equal(parsed.disclaimer, SAMPLE_NOTICE.text);

  const viewModel = buildAssessmentResultViewModel({ ...parsed, accountId: 'user-a' });
  assert.equal(viewModel.outcomeMeta.tone, 'warning');
  assert.equal(viewModel.isPartiallyIncomplete, false);
  assert.ok(
    !viewModel.outcomeMeta.description.toLocaleLowerCase('tr-TR').includes('eşleşme bulunamadı'),
  );
  assert.ok(!viewModel.outcomeMeta.description.toLocaleLowerCase('tr-TR').includes('güvenlidir'));
  assert.ok(viewModel.outcomeMeta.description.includes('güvenlik güvencesi vermez'));
  assert.deepEqual(viewModel.unavailableCheckMessages, [
    CHECK_CODE_DESCRIPTIONS.PRODUCT_RECORD_NOT_VERIFIED,
    CHECK_CODE_DESCRIPTIONS.ALLERGY_LIST_NOT_RECORDED,
  ]);
  assert.equal(viewModel.notCheckedScopeItems.length, 5);
  assert.equal(viewModel.disclaimer, SAMPLE_NOTICE.text);
  assert.equal(viewModel.emptySourcesNotice, EMPTY_ASSESSMENT_SOURCES_NOTICE);
});

// 18. S6-08 COMPLETE + noMatch (NO_MATCHING_INGREDIENT & NONE_REPORTED): info tone, exact badges, backend message preserved.
test('18. COMPLETE + noMatch handles NO_MATCHING_INGREDIENT and NONE_REPORTED with info tone and exact backend message', () => {
  const noMatchMessage =
    'Profilinizde kayıtlı etken madde alerjileri ile bu ürünün kontrol edilen etken maddeleri arasında aynı etken madde bulunmadı.';
  const noMatchParsed = parseAllergyAssessmentResponse(
    createWireResponse({
      assessmentStatus: 'COMPLETE',
      warnings: [],
      unavailableChecks: [],
      noMatch: { basis: 'NO_MATCHING_INGREDIENT', message: noMatchMessage },
    }),
    '42',
  );

  assert.equal(noMatchParsed.outcome, 'no_match_found');
  assert.equal(noMatchParsed.assessmentStatus, 'complete');
  const noMatchVm = buildAssessmentResultViewModel({ ...noMatchParsed, accountId: 'user-a' });
  assert.equal(noMatchVm.outcomeMeta.tone, 'info');
  assert.equal(noMatchVm.outcomeMeta.badgeLabel, 'Etken Madde Eşleşmesi Yok');
  assert.equal(noMatchVm.outcomeMeta.description, noMatchMessage);
  assert.equal(noMatchVm.notCheckedScopeItems.length, 5);
  assert.equal(noMatchVm.disclaimer, SAMPLE_NOTICE.text);

  const noneReportedMessage =
    'Profilinizde etken madde alerjisi bildirilmediği için bu ürün için etken madde alerjisi uyarısı oluşmadı.';
  const noneReportedParsed = parseAllergyAssessmentResponse(
    createWireResponse({
      assessmentStatus: 'COMPLETE',
      warnings: [],
      unavailableChecks: [],
      checkedScope: {
        datasetVersionId: 'ds-2026-05',
        allergyListStatus: 'NONE_REPORTED',
        checkedAllergyIngredientIds: [],
        checkedComponents: [
          { ingredientId: '8', name: 'Parasetamol', verification: 'VERIFIED', sourceId: '31' },
        ],
        matchBasis: ['SAME_INGREDIENT'],
        notChecked: ALL_NOT_CHECKED_CODES,
      },
      noMatch: { basis: 'NONE_REPORTED', message: noneReportedMessage },
    }),
    '42',
  );

  assert.equal(noneReportedParsed.outcome, 'no_match_found');
  const noneReportedVm = buildAssessmentResultViewModel({
    ...noneReportedParsed,
    accountId: 'user-a',
  });
  assert.equal(noneReportedVm.outcomeMeta.tone, 'info');
  assert.equal(noneReportedVm.outcomeMeta.badgeLabel, 'Bildirilmiş Alerji Yok');
  assert.equal(noneReportedVm.outcomeMeta.description, noneReportedMessage);
  assert.equal(noneReportedVm.notCheckedScopeItems.length, 5);
  assert.equal(noneReportedVm.disclaimer, SAMPLE_NOTICE.text);

  // Also verify summary warning banner triggers when hasGaps is false but overallVerificationStatus is unverified
  const unverifiedOverallSummary = buildProductVerificationSummary(
    createSampleMedication({ verificationStatus: 'unverified' }),
  );
  assert.equal(unverifiedOverallSummary.hasGaps, false);
  assert.equal(shouldShowVerificationWarningBanner(unverifiedOverallSummary), true);
});

// 19. Warning priority sorting, nullable ingredient/source fallbacks, and unsafe source URL stripping.
test('19. warnings sort active before retired and CURRENT_KUB first, resolve nullable names/titles, and strip unsafe URLs', () => {
  const parsed = parseAllergyAssessmentResponse(
    createWireResponse({
      assessmentStatus: 'INCOMPLETE',
      checkedScope: {
        datasetVersionId: 'ds-2026-05',
        allergyListStatus: 'PRESENT',
        checkedAllergyIngredientIds: ['11', '12', '13'],
        checkedComponents: [
          {
            ingredientId: '11',
            name: 'Çözümlenen Madde',
            verification: 'VERIFIED',
            sourceId: '50',
          },
          {
            ingredientId: '12',
            name: 'Aktif Kaynaksız',
            verification: 'UNVERIFIED',
            sourceId: null,
          },
          { ingredientId: '13', name: 'Pasif Alerji', verification: 'VERIFIED', sourceId: '51' },
        ],
        matchBasis: ['SAME_INGREDIENT'],
        notChecked: ALL_NOT_CHECKED_CODES,
      },
      warnings: [
        // 1st in input: retired + CURRENT_KUB (should sort last)
        createWireWarning({
          allergyIngredientId: '13',
          componentIngredientId: '13',
          ingredientName: 'Pasif Alerji',
          allergyRetired: true,
          sourceStatus: 'CURRENT_KUB',
          source: {
            sourceId: '51',
            documentType: null,
            title: null,
            url: 'data:text/html,<script>alert(1)</script>',
            section: null,
          },
        }),
        // 2nd in input: active + CURRENT_KUB_NOT_FOUND (should sort 2nd)
        createWireWarning({
          allergyIngredientId: '12',
          componentIngredientId: '12',
          ingredientName: 'Aktif Kaynaksız',
          allergyRetired: false,
          componentVerification: 'UNVERIFIED',
          sourceStatus: 'CURRENT_KUB_NOT_FOUND',
          source: null,
        }),
        // 3rd in input: active + CURRENT_KUB + ingredientName: null + unsafe javascript: URL (should sort 1st)
        createWireWarning({
          allergyIngredientId: '11',
          componentIngredientId: '11',
          ingredientName: null,
          allergyRetired: false,
          sourceStatus: 'CURRENT_KUB',
          source: {
            sourceId: '50',
            documentType: 'KÜB',
            title: null,
            url: 'javascript:alert(1)',
            section: '4.3',
          },
        }),
      ],
      unavailableChecks: [{ code: 'COMPONENT_SOURCE_MISSING', ingredientIds: ['12'], pairs: [] }],
      noMatch: null,
    }),
    '42',
  );

  // Order: active+CURRENT_KUB (11) -> active+CURRENT_KUB_NOT_FOUND (12) -> retired+CURRENT_KUB (13)
  assert.deepEqual(
    parsed.warnings.map((w) => w.componentIngredientId),
    ['11', '12', '13'],
  );
  // Nullable ingredientName resolved from checkedComponents
  assert.equal(parsed.warnings[0].ingredientName, 'Çözümlenen Madde');
  // Nullable source.title falls back to documentType ('KÜB') or 'Güncel KÜB Belgesi'
  assert.equal(parsed.warnings[0].source?.title, 'KÜB');
  assert.equal(parsed.warnings[2].source?.title, 'Güncel KÜB Belgesi');
  // Unsafe javascript: and data: URLs stripped
  assert.equal(parsed.warnings[0].source?.url, undefined);
  assert.equal(parsed.warnings[2].source?.url, undefined);

  // file: URL also stripped
  const fileUrlParsed = parseAllergyAssessmentResponse(
    createWireResponse({
      assessmentStatus: 'COMPLETE',
      warnings: [
        createWireWarning({
          source: {
            sourceId: '60',
            documentType: 'KÜB',
            title: 'Yerel Dosya',
            url: 'file:///etc/passwd',
            section: null,
          },
        }),
      ],
      noMatch: null,
    }),
    '42',
  );
  assert.equal(fileUrlParsed.sources[0].url, undefined);
});

// 20. Fail-closed contract validation: unknown enums, contradictions, medication.id mismatch, null/array payloads.
test('20. parseAllergyAssessmentResponse rejects unknown enums, contradictory payloads, medication.id mismatch, and malformed roots', () => {
  // Root & expectedProductId checks
  assert.throws(() => parseAllergyAssessmentResponse(null, '42'), AllergyAssessmentContractError);
  assert.throws(() => parseAllergyAssessmentResponse([], '42'), AllergyAssessmentContractError);
  assert.throws(
    () => parseAllergyAssessmentResponse(createWireResponse(), null),
    AllergyAssessmentContractError,
  );
  assert.throws(
    () => parseAllergyAssessmentResponse(createWireResponse(), '   '),
    AllergyAssessmentContractError,
  );

  // Unknown assessmentStatus
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(createWireResponse({ assessmentStatus: 'PROCESSING' }), '42'),
    AllergyAssessmentContractError,
  );

  // Unknown CheckCode
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        createWireResponse({
          assessmentStatus: 'INCOMPLETE',
          noMatch: null,
          unavailableChecks: [{ code: 'NEW_CODE', ingredientIds: [], pairs: [] }],
        }),
        '42',
      ),
    AllergyAssessmentContractError,
  );

  // Unknown notChecked scope code
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        createWireResponse({
          checkedScope: {
            ...createWireResponse().checkedScope,
            notChecked: ['EXCIPIENTS', 'UNKNOWN_SCOPE'],
          },
        }),
        '42',
      ),
    AllergyAssessmentContractError,
  );

  // COMPLETE + non-empty unavailableChecks
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        createWireResponse({
          assessmentStatus: 'COMPLETE',
          unavailableChecks: [
            { code: 'PRODUCT_RECORD_NOT_VERIFIED', ingredientIds: [], pairs: [] },
          ],
        }),
        '42',
      ),
    AllergyAssessmentContractError,
  );

  // COMPLETE + warnings: [] + noMatch: null
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        createWireResponse({
          assessmentStatus: 'COMPLETE',
          warnings: [],
          unavailableChecks: [],
          noMatch: null,
        }),
        '42',
      ),
    AllergyAssessmentContractError,
  );

  // INCOMPLETE + unavailableChecks: []
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        createWireResponse({
          assessmentStatus: 'INCOMPLETE',
          warnings: [],
          unavailableChecks: [],
          noMatch: null,
        }),
        '42',
      ),
    AllergyAssessmentContractError,
  );

  // CURRENT_KUB + source: null
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        createWireResponse({
          assessmentStatus: 'COMPLETE',
          warnings: [createWireWarning({ sourceStatus: 'CURRENT_KUB', source: null })],
          noMatch: null,
        }),
        '42',
      ),
    AllergyAssessmentContractError,
  );

  // CURRENT_KUB_NOT_FOUND + non-null source
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        createWireResponse({
          assessmentStatus: 'INCOMPLETE',
          warnings: [
            createWireWarning({
              sourceStatus: 'CURRENT_KUB_NOT_FOUND',
              source: SAMPLE_KUB_SOURCE,
            }),
          ],
          unavailableChecks: [
            { code: 'COMPONENT_SOURCE_MISSING', ingredientIds: ['9'], pairs: [] },
          ],
          noMatch: null,
        }),
        '42',
      ),
    AllergyAssessmentContractError,
  );

  // medication.id !== expectedProductId
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        createWireResponse({
          medication: { id: '99', name: 'Başka İlaç', catalogStatus: 'VERIFIED' },
        }),
        '42',
      ),
    AllergyAssessmentContractError,
  );

  // Direct parseAllergyAssessmentResponse throws AllergyAssessmentNotAssessedError for NOT_ASSESSED
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        {
          assessmentStatus: 'NOT_ASSESSED',
          reason: 'NOT_CONFIRMED',
          medication: null,
          warnings: [],
          unavailableChecks: [],
          checkedScope: null,
          noMatch: null,
          notice: SAMPLE_NOTICE,
        },
        '42',
      ),
    (error) =>
      error instanceof AllergyAssessmentNotAssessedError &&
      error.reason === 'NOT_CONFIRMED' &&
      error.notice.code === 'INFORMATIONAL_USE_ONLY',
  );
});

// 21. Integration tests for requestLimitedAllergyAssessment + getVerificationErrorActionPlan:
//     abort, NOT_ASSESSED, 503 unavailable reasons, 403 TCKN_REQUIRED, 413/415, 401/403/404.
test('21. requestLimitedAllergyAssessment maps abort, NOT_ASSESSED, 503, 403 TCKN_REQUIRED, 413/415, and 401/403/404 accurately with recovery plans', async () => {
  const originalFetch = globalThis.fetch;

  try {
    // 21a. Pre-aborted signal never invokes fetch
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return createMockJsonResponse(200, createWireResponse());
    };

    const preAborted = new AbortController();
    preAborted.abort();
    await assert.rejects(
      () =>
        requestLimitedAllergyAssessment({
          productId: '42',
          accountId: 'user-a',
          confirmed: true,
          signal: preAborted.signal,
        }),
      AllergyAssessmentAbortedError,
    );
    assert.equal(fetchCalls, 0);

    // 21b. Mid-flight abort throws AllergyAssessmentAbortedError (never NETWORK_ERROR)
    globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted.');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });

    const midController = new AbortController();
    const midFlightPromise = requestLimitedAllergyAssessment({
      productId: '42',
      accountId: 'user-a',
      confirmed: true,
      signal: midController.signal,
    });
    midController.abort();
    await assert.rejects(() => midFlightPromise, AllergyAssessmentAbortedError);

    // 21c. 200 NOT_ASSESSED (NOT_CONFIRMED) -> NOT_ASSESSED -> return_to_confirmation
    globalThis.fetch = async () =>
      createMockJsonResponse(200, {
        assessmentStatus: 'NOT_ASSESSED',
        reason: 'NOT_CONFIRMED',
        medication: null,
        warnings: [],
        unavailableChecks: [],
        checkedScope: null,
        noMatch: null,
        notice: SAMPLE_NOTICE,
      });
    await assert.rejects(
      () =>
        requestLimitedAllergyAssessment({
          productId: '42',
          accountId: 'user-a',
          confirmed: true,
        }),
      (error) => {
        assert.ok(error instanceof AllergyAssessmentError);
        assert.equal(error.code, 'NOT_ASSESSED');
        assert.equal(error.retryable, false);
        assert.deepEqual(error.reasonCodes, ['NOT_CONFIRMED']);
        assert.deepEqual(
          getVerificationErrorActionPlan({
            code: error.code,
            retryable: error.retryable,
            message: error.userMessage,
          }),
          {
            primaryAction: 'return_to_confirmation',
            canRetry: false,
            canReauthenticate: false,
            canGoToHealthProfile: false,
            canReturnToConfirmation: true,
            canSelectAlternative: true,
          },
        );
        return true;
      },
    );

    // 21d. 200 NOT_ASSESSED (PRODUCT_NOT_AVAILABLE) -> NOT_FOUND -> select_alternative
    globalThis.fetch = async () =>
      createMockJsonResponse(200, {
        assessmentStatus: 'NOT_ASSESSED',
        reason: 'PRODUCT_NOT_AVAILABLE',
        medication: null,
        warnings: [],
        unavailableChecks: [],
        checkedScope: null,
        noMatch: null,
        notice: SAMPLE_NOTICE,
      });
    await assert.rejects(
      () =>
        requestLimitedAllergyAssessment({
          productId: '42',
          accountId: 'user-a',
          confirmed: true,
        }),
      (error) => {
        assert.ok(error instanceof AllergyAssessmentError);
        assert.equal(error.code, 'NOT_FOUND');
        assert.equal(error.retryable, false);
        assert.equal(error.userMessage, NOT_ASSESSED_REASON_DESCRIPTIONS.PRODUCT_NOT_AVAILABLE);
        assert.deepEqual(
          getVerificationErrorActionPlan({
            code: error.code,
            retryable: error.retryable,
            message: error.userMessage,
          }),
          {
            primaryAction: 'select_alternative',
            canRetry: false,
            canReauthenticate: false,
            canGoToHealthProfile: false,
            canReturnToConfirmation: false,
            canSelectAlternative: true,
          },
        );
        return true;
      },
    );

    // 21e. 503 CATALOG_UNAVAILABLE, PROFILE_UNAVAILABLE, AUTH_UNAVAILABLE -> SERVICE_UNAVAILABLE (retryable: true -> retry)
    for (const scenario of [
      {
        body: {
          assessmentStatus: 'NOT_ASSESSED',
          reason: 'CATALOG_UNAVAILABLE',
          medication: null,
          warnings: [],
          unavailableChecks: [],
          checkedScope: null,
          noMatch: null,
          notice: SAMPLE_NOTICE,
        },
        expectedReason: 'CATALOG_UNAVAILABLE',
      },
      {
        body: {
          assessmentStatus: 'NOT_ASSESSED',
          reason: 'PROFILE_UNAVAILABLE',
          medication: null,
          warnings: [],
          unavailableChecks: [],
          checkedScope: null,
          noMatch: null,
          notice: SAMPLE_NOTICE,
        },
        expectedReason: 'PROFILE_UNAVAILABLE',
      },
      {
        body: { code: 'AUTH_UNAVAILABLE', message: 'Auth store unavailable' },
        expectedReason: 'AUTH_UNAVAILABLE',
      },
    ]) {
      globalThis.fetch = async () => createMockJsonResponse(503, scenario.body);
      await assert.rejects(
        () =>
          requestLimitedAllergyAssessment({
            productId: '42',
            accountId: 'user-a',
            confirmed: true,
          }),
        (error) => {
          assert.ok(error instanceof AllergyAssessmentError);
          assert.equal(error.code, 'SERVICE_UNAVAILABLE');
          assert.equal(error.retryable, true);
          assert.deepEqual(error.reasonCodes, [scenario.expectedReason]);
          assert.equal(
            getVerificationErrorActionPlan({
              code: error.code,
              retryable: error.retryable,
              message: error.userMessage,
            }).primaryAction,
            'retry',
          );
          return true;
        },
      );
    }

    // 21f. 403 TCKN_REQUIRED -> TCKN_REQUIRED (go_to_health_profile, canGoToHealthProfile: true, canReauthenticate: true, canSelectAlternative: false)
    globalThis.fetch = async () =>
      createMockJsonResponse(403, { code: 'TCKN_REQUIRED', message: 'TCKN required' });
    await assert.rejects(
      () =>
        requestLimitedAllergyAssessment({
          productId: '42',
          accountId: 'user-a',
          confirmed: true,
        }),
      (error) => {
        assert.ok(error instanceof AllergyAssessmentError);
        assert.equal(error.code, 'TCKN_REQUIRED');
        assert.equal(error.retryable, false);
        assert.deepEqual(
          getVerificationErrorActionPlan({
            code: error.code,
            retryable: error.retryable,
            message: error.userMessage,
          }),
          {
            primaryAction: 'go_to_health_profile',
            canRetry: false,
            canReauthenticate: true,
            canGoToHealthProfile: true,
            canReturnToConfirmation: false,
            canSelectAlternative: false,
          },
        );
        return true;
      },
    );

    // 21g. 413 and 415 -> INVALID_REQUEST (retryable: false)
    for (const status of [413, 415]) {
      globalThis.fetch = async () =>
        createMockJsonResponse(status, {
          code: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'UNSUPPORTED_MEDIA_TYPE',
        });
      await assert.rejects(
        () =>
          requestLimitedAllergyAssessment({
            productId: '42',
            accountId: 'user-a',
            confirmed: true,
          }),
        (error) =>
          error instanceof AllergyAssessmentError &&
          error.code === 'INVALID_REQUEST' &&
          error.status === status &&
          error.retryable === false,
      );
    }

    // 21h. 401 UNAUTHENTICATED and 403 FORBIDDEN -> reauthenticate (retryable: false)
    for (const [status, code, expectedCode] of [
      [401, 'UNAUTHENTICATED', 'UNAUTHORIZED'],
      [403, 'FORBIDDEN', 'FORBIDDEN'],
    ]) {
      globalThis.fetch = async () => createMockJsonResponse(status, { code });
      await assert.rejects(
        () =>
          requestLimitedAllergyAssessment({
            productId: '42',
            accountId: 'user-a',
            confirmed: true,
          }),
        (error) =>
          error instanceof AllergyAssessmentError &&
          error.code === expectedCode &&
          error.retryable === false &&
          getVerificationErrorActionPlan({
            code: error.code,
            retryable: error.retryable,
            message: error.userMessage,
          }).primaryAction === 'reauthenticate',
      );
    }

    // 21i. 404 -> NOT_FOUND (retryable: false)
    globalThis.fetch = async () => createMockJsonResponse(404, { code: 'NOT_FOUND' });
    await assert.rejects(
      () =>
        requestLimitedAllergyAssessment({
          productId: '42',
          accountId: 'user-a',
          confirmed: true,
        }),
      (error) =>
        error instanceof AllergyAssessmentError &&
        error.code === 'NOT_FOUND' &&
        error.retryable === false,
    );

    // Sanity check: all 5 scope labels exist
    assert.equal(Object.keys(NOT_CHECKED_SCOPE_DESCRIPTIONS).length, 5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 22. Fail-closed regression (Scenario 1): no_match_found with allergyListStatus === 'NOT_RECORDED' must error, never show no-match.
test('22. rejects COMPLETE no_match_found when checkedScope.allergyListStatus is NOT_RECORDED (parser + workflow error state)', async () => {
  const originalFetch = globalThis.fetch;

  const payloads = [
    createWireResponse({
      checkedScope: {
        ...createWireResponse().checkedScope,
        allergyListStatus: 'NOT_RECORDED',
        checkedAllergyIngredientIds: [],
      },
      noMatch: {
        basis: 'NO_MATCHING_INGREDIENT',
        message: 'Eşleşme bulunmadı.',
      },
    }),
    createWireResponse({
      checkedScope: {
        ...createWireResponse().checkedScope,
        allergyListStatus: 'NOT_RECORDED',
        checkedAllergyIngredientIds: [],
      },
      noMatch: {
        basis: 'NONE_REPORTED',
        message: 'Alerji bildirilmedi.',
      },
    }),
  ];

  try {
    for (const payload of payloads) {
      assert.throws(() => parseAllergyAssessmentResponse(payload, '42'), AllergyAssessmentContractError);

      globalThis.fetch = async () => createMockJsonResponse(200, payload);
      const controller = createProductVerificationController({
        initialAccount: ACCOUNT_A,
        requestAssessment: requestLimitedAllergyAssessment,
      });
      controller.selectProduct('42');
      await controller.confirm();

      const state = controller.getState();
      assert.equal(state.phase, 'error');
      assert.equal(state.error?.code, 'INVALID_RESPONSE');
      assert.equal(state.result, null);
      assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 23. Fail-closed regression (Scenario 2): no_match_found with empty checkedComponents must error for both bases.
test('23. rejects COMPLETE no_match_found when checkedScope.checkedComponents is empty (parser + workflow error state)', async () => {
  const originalFetch = globalThis.fetch;

  const payloads = [
    createWireResponse({
      checkedScope: {
        ...createWireResponse().checkedScope,
        checkedComponents: [],
      },
      noMatch: {
        basis: 'NO_MATCHING_INGREDIENT',
        message: 'Eşleşme bulunmadı.',
      },
    }),
    createWireResponse({
      checkedScope: {
        ...createWireResponse().checkedScope,
        allergyListStatus: 'NONE_REPORTED',
        checkedAllergyIngredientIds: [],
        checkedComponents: [],
      },
      noMatch: {
        basis: 'NONE_REPORTED',
        message: 'Alerji bildirilmedi.',
      },
    }),
  ];

  try {
    for (const payload of payloads) {
      assert.throws(() => parseAllergyAssessmentResponse(payload, '42'), AllergyAssessmentContractError);

      globalThis.fetch = async () => createMockJsonResponse(200, payload);
      const controller = createProductVerificationController({
        initialAccount: ACCOUNT_A,
        requestAssessment: requestLimitedAllergyAssessment,
      });
      controller.selectProduct('42');
      await controller.confirm();

      const state = controller.getState();
      assert.equal(state.phase, 'error');
      assert.equal(state.error?.code, 'INVALID_RESPONSE');
      assert.equal(state.result, null);
      assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 24. Fail-closed regression (Scenario 3): allergyListStatus === 'PRESENT' with empty checkedAllergyIngredientIds on no_match_found must error.
test('24. rejects COMPLETE no_match_found when allergyListStatus is PRESENT but checkedAllergyIngredientIds is empty (parser + workflow error state)', async () => {
  const originalFetch = globalThis.fetch;

  const payload = createWireResponse({
    checkedScope: {
      ...createWireResponse().checkedScope,
      allergyListStatus: 'PRESENT',
      checkedAllergyIngredientIds: [],
    },
    noMatch: {
      basis: 'NO_MATCHING_INGREDIENT',
      message: 'Eşleşme bulunmadı.',
    },
  });

  try {
    assert.throws(() => parseAllergyAssessmentResponse(payload, '42'), AllergyAssessmentContractError);

    globalThis.fetch = async () => createMockJsonResponse(200, payload);
    const controller = createProductVerificationController({
      initialAccount: ACCOUNT_A,
      requestAssessment: requestLimitedAllergyAssessment,
    });
    controller.selectProduct('42');
    await controller.confirm();

    const state = controller.getState();
    assert.equal(state.phase, 'error');
    assert.equal(state.error?.code, 'INVALID_RESPONSE');
    assert.equal(state.result, null);
    assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 25. Fail-closed regression (Scenario 4): overlapping ingredientId between checkedAllergyIngredientIds and checkedComponents with NO_MATCHING_INGREDIENT must error.
test('25. rejects contradictory NO_MATCHING_INGREDIENT when checkedAllergyIngredientIds overlaps checkedComponents.ingredientId (parser + workflow error state)', async () => {
  const originalFetch = globalThis.fetch;

  const payload = createWireResponse({
    checkedScope: {
      ...createWireResponse().checkedScope,
      allergyListStatus: 'PRESENT',
      checkedAllergyIngredientIds: ['9', '8'],
      checkedComponents: [
        {
          ingredientId: '8',
          name: 'Parasetamol',
          verification: 'VERIFIED',
          sourceId: '31',
        },
      ],
    },
    noMatch: {
      basis: 'NO_MATCHING_INGREDIENT',
      message: 'Eşleşme bulunmadı.',
    },
  });

  try {
    assert.throws(() => parseAllergyAssessmentResponse(payload, '42'), AllergyAssessmentContractError);

    globalThis.fetch = async () => createMockJsonResponse(200, payload);
    const controller = createProductVerificationController({
      initialAccount: ACCOUNT_A,
      requestAssessment: requestLimitedAllergyAssessment,
    });
    controller.selectProduct('42');
    await controller.confirm();

    const state = controller.getState();
    assert.equal(state.phase, 'error');
    assert.equal(state.error?.code, 'INVALID_RESPONSE');
    assert.equal(state.result, null);
    assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 26. Fail-closed regression: NONE_REPORTED with allergyListStatus === 'PRESENT' and overlapping ingredientId must error.
test('26. rejects contradictory NONE_REPORTED when allergyListStatus is PRESENT and checkedAllergyIngredientIds overlaps checkedComponents', async () => {
  const originalFetch = globalThis.fetch;

  const payload = createWireResponse({
    checkedScope: {
      ...createWireResponse().checkedScope,
      allergyListStatus: 'PRESENT',
      checkedAllergyIngredientIds: ['8'],
      checkedComponents: [
        {
          ingredientId: '8',
          name: 'Parasetamol',
          verification: 'VERIFIED',
          sourceId: '31',
        },
      ],
    },
    noMatch: {
      basis: 'NONE_REPORTED',
      message: 'Alerji bildirilmedi.',
    },
  });

  try {
    assert.throws(
      () => parseAllergyAssessmentResponse(payload, '42'),
      AllergyAssessmentContractError,
    );

    globalThis.fetch = async () => createMockJsonResponse(200, payload);
    const controller = createProductVerificationController({
      initialAccount: ACCOUNT_A,
      requestAssessment: requestLimitedAllergyAssessment,
    });
    controller.selectProduct('42');
    await controller.confirm();

    const state = controller.getState();
    assert.equal(state.phase, 'error');
    assert.equal(state.error?.code, 'INVALID_RESPONSE');
    assert.equal(state.result, null);
    assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 27. Fail-closed regression: NONE_REPORTED with allergyListStatus === 'NONE_REPORTED' but non-empty checkedAllergyIngredientIds must error.
test('27. rejects contradictory NONE_REPORTED when checkedAllergyIngredientIds is non-empty despite allergyListStatus NONE_REPORTED', async () => {
  const originalFetch = globalThis.fetch;

  const payload = createWireResponse({
    checkedScope: {
      ...createWireResponse().checkedScope,
      allergyListStatus: 'NONE_REPORTED',
      checkedAllergyIngredientIds: ['9'],
      checkedComponents: [
        {
          ingredientId: '8',
          name: 'Parasetamol',
          verification: 'VERIFIED',
          sourceId: '31',
        },
      ],
    },
    noMatch: {
      basis: 'NONE_REPORTED',
      message: 'Alerji bildirilmedi.',
    },
  });

  try {
    assert.throws(
      () => parseAllergyAssessmentResponse(payload, '42'),
      AllergyAssessmentContractError,
    );

    globalThis.fetch = async () => createMockJsonResponse(200, payload);
    const controller = createProductVerificationController({
      initialAccount: ACCOUNT_A,
      requestAssessment: requestLimitedAllergyAssessment,
    });
    controller.selectProduct('42');
    await controller.confirm();

    const state = controller.getState();
    assert.equal(state.phase, 'error');
    assert.equal(state.error?.code, 'INVALID_RESPONSE');
    assert.equal(state.result, null);
    assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 28. Fail-closed regression: NO_MATCHING_INGREDIENT with allergyListStatus === 'NONE_REPORTED' must error.
test('28. rejects contradictory NO_MATCHING_INGREDIENT when checkedScope.allergyListStatus is NONE_REPORTED', async () => {
  const originalFetch = globalThis.fetch;

  const payload = createWireResponse({
    checkedScope: {
      ...createWireResponse().checkedScope,
      allergyListStatus: 'NONE_REPORTED',
      checkedAllergyIngredientIds: [],
      checkedComponents: [
        {
          ingredientId: '8',
          name: 'Parasetamol',
          verification: 'VERIFIED',
          sourceId: '31',
        },
      ],
    },
    noMatch: {
      basis: 'NO_MATCHING_INGREDIENT',
      message: 'Eşleşme bulunmadı.',
    },
  });

  try {
    assert.throws(
      () => parseAllergyAssessmentResponse(payload, '42'),
      AllergyAssessmentContractError,
    );

    globalThis.fetch = async () => createMockJsonResponse(200, payload);
    const controller = createProductVerificationController({
      initialAccount: ACCOUNT_A,
      requestAssessment: requestLimitedAllergyAssessment,
    });
    controller.selectProduct('42');
    await controller.confirm();

    const state = controller.getState();
    assert.equal(state.phase, 'error');
    assert.equal(state.error?.code, 'INVALID_RESPONSE');
    assert.equal(state.result, null);
    assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

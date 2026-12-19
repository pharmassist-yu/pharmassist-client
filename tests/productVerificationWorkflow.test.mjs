import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AllergyAssessmentContractError,
  AllergyAssessmentNotAssessedError,
  buildProductVerificationSummary,
  DEFAULT_ALLERGY_ASSESSMENT_DISCLAIMER,
  DEFAULT_INCOMPLETE_UNCHECKED_FACTOR,
  parseAllergyAssessmentResponse,
  REASON_CODE_DESCRIPTIONS,
} from '../src/services/allergyAssessmentContract.ts';

process.env.EXPO_PUBLIC_API_URL ||= 'https://api.pharmassist.test';

const { AllergyAssessmentAbortedError, AllergyAssessmentError, requestLimitedAllergyAssessment } =
  await import('../src/services/allergyAssessment.ts');

const {
  createProductVerificationController,
  getBoundAssessmentResult,
  productVerificationReducer,
} = await import('../src/services/productVerificationWorkflow.ts');

const {
  buildAssessmentResultViewModel,
  EMPTY_ASSESSMENT_SOURCES_NOTICE,
  EMPTY_MATCHED_ALLERGENS_NOTICE,
  getVerificationErrorActionPlan,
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

function createBoundResult(overrides = {}) {
  return {
    productId: '42',
    accountId: 'user-a',
    outcome: 'no_match_found',
    matchedAllergens: [],
    reasonCodes: [],
    reasons: [],
    uncheckedFactors: [],
    sources: [
      {
        id: 'src-1',
        title: 'TİTCK KÜB',
        publisher: 'TİTCK',
        url: 'https://www.titck.gov.tr/kub/42',
        verificationStatus: 'verified',
      },
    ],
    disclaimer: DEFAULT_ALLERGY_ASSESSMENT_DISCLAIMER,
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

  // User switches to product 99 before product 42 finishes
  controller.selectProduct('99');
  assert.equal(signalA?.aborted, true);
  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '99');

  // Late response for product 42 arrives anyway
  deferredA.resolve(createBoundResult({ productId: '42', accountId: 'user-a' }));
  await confirmPromise;

  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '99');
  assert.equal(controller.getState().result, null);
  assert.equal(controller.getBoundResult(ACCOUNT_A, '42'), null);
  assert.equal(controller.getBoundResult(ACCOUNT_A, '99'), null);

  // Even a direct stale reducer dispatch is discarded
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
  // 6a. Reject mid-flight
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

  // 6b. Cancel mid-flight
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
  // 7a. In-flight abort on account switch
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

  // 7b. Visible binding guard & clearing on logout / sessionId bump
  const controller2 = createProductVerificationController({
    initialAccount: ACCOUNT_A,
    requestAssessment: async (input) =>
      createBoundResult({ productId: input.productId, accountId: input.accountId }),
  });

  controller2.selectProduct('42');
  await controller2.confirm();
  const stateWithResult = controller2.getState();
  assert.equal(stateWithResult.phase, 'result');

  // Matching account & product sees exact bound result fields
  const visibleResult = getBoundAssessmentResult(stateWithResult, ACCOUNT_A, '42');
  assert.equal(visibleResult?.accountId, 'user-a');
  assert.equal(visibleResult?.productId, '42');
  assert.equal(visibleResult?.outcome, 'no_match_found');

  // Different account, different sessionId, null account, or different product gets null
  assert.equal(getBoundAssessmentResult(stateWithResult, ACCOUNT_B, '42'), null);
  assert.equal(
    getBoundAssessmentResult(stateWithResult, { accountId: 'user-a', sessionId: 99 }, '42'),
    null,
  );
  assert.equal(getBoundAssessmentResult(stateWithResult, null, '42'), null);
  assert.equal(getBoundAssessmentResult(stateWithResult, ACCOUNT_A, '99'), null);

  // Logout clears state
  controller2.syncAccount(null);
  assert.equal(controller2.getState().phase, 'idle');
  assert.equal(controller2.getState().result, null);
  assert.equal(controller2.getState().accountId, null);
});

// 8. Parsing all 3 assessed outcomes, safe source URLs, backend-first uncheckedFactors,
//    backend-preferred + client-fallback disclaimer, and rejecting NOT_ASSESSED / unknown outcomes.
test('8. parseAllergyAssessmentResponse handles 3 assessed outcomes, sources, uncheckedFactors, disclaimer, and rejects NOT_ASSESSED/unknown', () => {
  // 8a. MATCH_FOUND with backend disclaimer, backend uncheckedFactors, and unsafe URL stripped
  const matchResult = parseAllergyAssessmentResponse(
    {
      productId: '42',
      outcome: 'MATCH_FOUND',
      matchedAllergens: ['Amoksisilin', 'Amoksisilin'],
      reasonCodes: [],
      uncheckedFactors: ['Yardımcı maddeler bu sürümde kontrol edilmemiştir.'],
      sources: [
        {
          id: '1',
          title: 'Resmi KÜB',
          publisher: 'TİTCK',
          url: 'https://www.titck.gov.tr/kub/42',
          verificationStatus: 'verified',
        },
        {
          id: '2',
          title: 'Güvensiz Link',
          url: 'javascript:alert(1)',
          verificationStatus: 'unverified',
        },
      ],
      disclaimer: 'Backend tarafından sağlanan özel uyarı metni.',
    },
    '42',
  );

  assert.equal(matchResult.outcome, 'match_found');
  assert.deepEqual(matchResult.matchedAllergens, ['Amoksisilin']);
  assert.deepEqual(matchResult.uncheckedFactors, [
    'Yardımcı maddeler bu sürümde kontrol edilmemiştir.',
  ]);
  assert.equal(matchResult.sources[0].url, 'https://www.titck.gov.tr/kub/42');
  assert.equal(matchResult.sources[1].url, undefined);
  assert.equal(matchResult.disclaimer, 'Backend tarafından sağlanan özel uyarı metni.');

  // 8b. NO_MATCH_FOUND with missing disclaimer -> client fallback, empty uncheckedFactors
  const noMatchResult = parseAllergyAssessmentResponse(
    {
      productId: '42',
      outcome: 'NO_MATCH_FOUND',
      matchedAllergens: [],
      reasonCodes: [],
      uncheckedFactors: [],
      sources: [],
      disclaimer: '   ',
    },
    '42',
  );

  assert.equal(noMatchResult.outcome, 'no_match_found');
  assert.deepEqual(noMatchResult.uncheckedFactors, []);
  assert.equal(noMatchResult.disclaimer, DEFAULT_ALLERGY_ASSESSMENT_DISCLAIMER);

  // 8c. INCOMPLETE with empty uncheckedFactors derives strictly from reasonCodes with exact Turkish strings
  const incompleteFromReasons = parseAllergyAssessmentResponse(
    {
      productId: '42',
      outcome: 'INCOMPLETE',
      matchedAllergens: [],
      reasonCodes: ['PRODUCT_RECORD_NOT_VERIFIED', 'ALLERGY_LIST_NOT_RECORDED'],
      uncheckedFactors: [],
      sources: [],
    },
    '42',
  );

  assert.equal(incompleteFromReasons.outcome, 'incomplete');
  assert.deepEqual(incompleteFromReasons.uncheckedFactors, [
    REASON_CODE_DESCRIPTIONS.PRODUCT_RECORD_NOT_VERIFIED,
    REASON_CODE_DESCRIPTIONS.ALLERGY_LIST_NOT_RECORDED,
  ]);
  assert.equal(incompleteFromReasons.reasons[0].code, 'PRODUCT_RECORD_NOT_VERIFIED');
  assert.equal(incompleteFromReasons.reasons[1].code, 'ALLERGY_LIST_NOT_RECORDED');
  assert.equal(incompleteFromReasons.disclaimer, DEFAULT_ALLERGY_ASSESSMENT_DISCLAIMER);

  // 8d. INCOMPLETE with neither uncheckedFactors nor reasonCodes -> single honest fallback item
  const incompleteBare = parseAllergyAssessmentResponse(
    {
      productId: '42',
      outcome: 'INCOMPLETE',
      matchedAllergens: [],
      reasonCodes: [],
      uncheckedFactors: [],
      sources: [],
    },
    '42',
  );
  assert.deepEqual(incompleteBare.uncheckedFactors, [DEFAULT_INCOMPLETE_UNCHECKED_FACTOR]);

  // 8e. NOT_ASSESSED is NEVER accepted as an assessed outcome
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        {
          productId: '42',
          outcome: 'NOT_ASSESSED',
          reasonCodes: ['NOT_CONFIRMED'],
        },
        '42',
      ),
    (error) =>
      error instanceof AllergyAssessmentNotAssessedError &&
      error.reasonCodes.includes('NOT_CONFIRMED'),
  );

  // 8f. Unknown outcome and productId mismatch are strictly rejected
  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        {
          productId: '42',
          outcome: 'MAYBE_SAFE',
        },
        '42',
      ),
    AllergyAssessmentContractError,
  );

  assert.throws(
    () =>
      parseAllergyAssessmentResponse(
        {
          productId: '99',
          outcome: 'NO_MATCH_FOUND',
        },
        '42',
      ),
    AllergyAssessmentContractError,
  );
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
          code: 'SERVER_ERROR',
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

  // Product A
  controller.selectProduct('101');
  await controller.confirm();
  assert.equal(controller.getState().phase, 'result');
  assert.equal(controller.getBoundResult(ACCOUNT_A, '101')?.outcome, 'match_found');

  // Switch to Product B
  controller.selectProduct('202');
  assert.equal(controller.getState().phase, 'pending_confirmation');
  assert.equal(controller.getState().productId, '202');
  assert.equal(controller.getState().result, null);
  assert.equal(controller.getBoundResult(ACCOUNT_A, '101'), null);
  assert.deepEqual(calledProductIds, ['101']);

  // Confirm Product B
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

  // Second confirm tap while still assessing must be a complete no-op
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

  // retry in idle -> no-op
  await controller.retry();
  assert.equal(callCount, 0);
  assert.equal(controller.getState().phase, 'idle');

  // retry in pending_confirmation -> no-op
  controller.selectProduct('42');
  await controller.retry();
  assert.equal(callCount, 0);
  assert.equal(controller.getState().phase, 'pending_confirmation');

  // Trigger non-retryable 401 error
  await controller.confirm();
  assert.equal(callCount, 1);
  assert.equal(controller.getState().phase, 'error');
  assert.equal(controller.getState().error?.retryable, false);
  const errorSeq = controller.getState().requestSeq;

  // Both retry() and confirm() must be rejected (0 additional calls, phase stays 'error')
  await controller.retry();
  await controller.confirm();
  assert.equal(callCount, 1);
  assert.equal(controller.getState().phase, 'error');
  assert.equal(controller.getState().requestSeq, errorSeq);

  // retry in rejected -> no-op
  controller.reject();
  await controller.retry();
  assert.equal(callCount, 1);
  assert.equal(controller.getState().phase, 'rejected');

  // retry in result -> no-op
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

// 14. Contract strictness: null/array payloads, invalid expectedProductId, and unsafe URL schemes.
test('14. parseAllergyAssessmentResponse rejects null/array payloads, invalid expectedProductId, and strips javascript/data/file source URLs', () => {
  assert.throws(() => parseAllergyAssessmentResponse(null, '42'), AllergyAssessmentContractError);
  assert.throws(() => parseAllergyAssessmentResponse([], '42'), AllergyAssessmentContractError);
  assert.throws(
    () => parseAllergyAssessmentResponse({ outcome: 'NO_MATCH_FOUND' }, null),
    AllergyAssessmentContractError,
  );
  assert.throws(
    () => parseAllergyAssessmentResponse({ outcome: 'NO_MATCH_FOUND' }, '   '),
    AllergyAssessmentContractError,
  );

  const parsed = parseAllergyAssessmentResponse(
    {
      productId: '42',
      outcome: 'NO_MATCH_FOUND',
      sources: [
        { id: '1', title: 'JS', url: 'javascript:alert(1)' },
        { id: '2', title: 'Data', url: 'data:text/html,<script>alert(1)</script>' },
        { id: '3', title: 'File', url: 'file:///etc/passwd' },
        { id: '4', title: 'HTTPS', url: 'https://www.titck.gov.tr/kub/42' },
      ],
    },
    '42',
  );

  assert.equal(parsed.sources[0].url, undefined);
  assert.equal(parsed.sources[1].url, undefined);
  assert.equal(parsed.sources[2].url, undefined);
  assert.equal(parsed.sources[3].url, 'https://www.titck.gov.tr/kub/42');
});

// 15. Integration tests for requestLimitedAllergyAssessment with real apiRequest + mocked globalThis.fetch.
test('15. requestLimitedAllergyAssessment handles pre-abort, mid-flight abort, 401/403, 503, and NOT_ASSESSED via apiRequest', async () => {
  const originalFetch = globalThis.fetch;

  try {
    // 15a. Pre-aborted signal never invokes fetch
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return createMockJsonResponse(200, { outcome: 'NO_MATCH_FOUND' });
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

    // 15b. Mid-flight AbortController.abort() throws AllergyAssessmentAbortedError (never NETWORK_ERROR)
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

    // 15c. HTTP 401 -> UNAUTHORIZED, retryable: false
    globalThis.fetch = async () => createMockJsonResponse(401, { code: 'UNAUTHORIZED' });
    await assert.rejects(
      () =>
        requestLimitedAllergyAssessment({
          productId: '42',
          accountId: 'user-a',
          confirmed: true,
        }),
      (error) =>
        error instanceof AllergyAssessmentError &&
        error.code === 'UNAUTHORIZED' &&
        error.retryable === false,
    );

    // 15d. HTTP 403 -> FORBIDDEN, retryable: false
    globalThis.fetch = async () => createMockJsonResponse(403, { code: 'FORBIDDEN' });
    await assert.rejects(
      () =>
        requestLimitedAllergyAssessment({
          productId: '42',
          accountId: 'user-a',
          confirmed: true,
        }),
      (error) =>
        error instanceof AllergyAssessmentError &&
        error.code === 'FORBIDDEN' &&
        error.retryable === false,
    );

    // 15e. HTTP 503 -> SERVER_ERROR, retryable: true
    globalThis.fetch = async () => createMockJsonResponse(503, { message: 'Service Unavailable' });
    await assert.rejects(
      () =>
        requestLimitedAllergyAssessment({
          productId: '42',
          accountId: 'user-a',
          confirmed: true,
        }),
      (error) =>
        error instanceof AllergyAssessmentError &&
        error.code === 'SERVER_ERROR' &&
        error.retryable === true,
    );

    // 15f. HTTP 200 + wire NOT_ASSESSED -> NOT_ASSESSED, retryable: false
    globalThis.fetch = async () =>
      createMockJsonResponse(200, {
        productId: '42',
        outcome: 'NOT_ASSESSED',
        reasonCodes: ['NOT_CONFIRMED'],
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
        error.code === 'NOT_ASSESSED' &&
        error.retryable === false &&
        error.reasonCodes?.includes('NOT_CONFIRMED'),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 16. requestLimitedAllergyAssessment HTTP 404 -> AllergyAssessmentError(code: 'NOT_FOUND', retryable: false).
test('16. requestLimitedAllergyAssessment maps HTTP 404 to non-retryable NOT_FOUND error', async () => {
  const originalFetch = globalThis.fetch;

  try {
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
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 17. Re-selecting the same product while assessing aborts the in-flight request,
//     discards the late response, and returns to pending_confirmation.
test('17. selectProduct with the same productId during assessing aborts in-flight request and returns to pending_confirmation', async () => {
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

// 18. Presentation helpers: TR locale deduplication, overallVerificationStatus warning banner,
//     and empty match/sources notices.
test('18. productVerificationPresentation handles Turkish case-insensitive deduplication, unverified banner, and empty notices', () => {
  // 18a. Turkish locale case-insensitive deduplication between uncheckedFactors and reasons
  const viewModelDedup = buildAssessmentResultViewModel(
    createBoundResult({
      outcome: 'incomplete',
      uncheckedFactors: ['İlaç kaydı doğrulanmamıştır.'],
      reasons: [
        { code: 'PRODUCT_RECORD_NOT_VERIFIED', message: 'ilaç kaydı doğrulanmamıştır.' },
        { code: 'ALLERGY_LIST_NOT_RECORDED', message: 'Alerji listesi kayıtlı değil.' },
      ],
    }),
  );

  assert.deepEqual(viewModelDedup.uncheckedFactors, ['İlaç kaydı doğrulanmamıştır.']);
  assert.deepEqual(viewModelDedup.additionalReasons, ['Alerji listesi kayıtlı değil.']);

  const viewModelAllOverlapping = buildAssessmentResultViewModel(
    createBoundResult({
      outcome: 'incomplete',
      uncheckedFactors: ['İlaç Kaydı Eksik'],
      reasons: [{ code: 'R1', message: 'ilaç kaydı eksik' }],
    }),
  );
  assert.deepEqual(viewModelAllOverlapping.additionalReasons, []);

  // 18b. hasGaps: false but overallVerificationStatus: 'unverified' still shows warning banner
  const unverifiedOverallSummary = buildProductVerificationSummary(
    createSampleMedication({ verificationStatus: 'unverified' }),
  );
  assert.equal(unverifiedOverallSummary.hasGaps, false);
  assert.equal(unverifiedOverallSummary.overallVerificationStatus, 'unverified');
  assert.equal(shouldShowVerificationWarningBanner(unverifiedOverallSummary), true);

  // 18c. match_found with empty matchedAllergens and empty sources populates both notices
  const emptyMatchViewModel = buildAssessmentResultViewModel(
    createBoundResult({
      outcome: 'match_found',
      matchedAllergens: [],
      sources: [],
    }),
  );
  assert.equal(emptyMatchViewModel.emptyMatchNotice, EMPTY_MATCHED_ALLERGENS_NOTICE);
  assert.equal(emptyMatchViewModel.emptySourcesNotice, EMPTY_ASSESSMENT_SOURCES_NOTICE);
  assert.equal(emptyMatchViewModel.hasSources, false);
});

// 19. getVerificationErrorActionPlan maps error codes and retryable states to exact recovery plans.
test('19. getVerificationErrorActionPlan returns exact recovery plans for auth, not-found, not-assessed, and retryable errors', () => {
  assert.deepEqual(
    getVerificationErrorActionPlan({
      code: 'UNAUTHORIZED',
      retryable: false,
      message: 'Oturum hatası.',
    }),
    {
      primaryAction: 'reauthenticate',
      canRetry: false,
      canReauthenticate: true,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    },
  );

  assert.deepEqual(
    getVerificationErrorActionPlan({
      code: 'FORBIDDEN',
      retryable: false,
      message: 'Yetki hatası.',
    }),
    {
      primaryAction: 'reauthenticate',
      canRetry: false,
      canReauthenticate: true,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    },
  );

  assert.deepEqual(
    getVerificationErrorActionPlan({
      code: 'NOT_FOUND',
      retryable: false,
      message: 'Kayıt bulunamadı.',
    }),
    {
      primaryAction: 'select_alternative',
      canRetry: false,
      canReauthenticate: false,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    },
  );

  assert.deepEqual(
    getVerificationErrorActionPlan({
      code: 'NOT_ASSESSED',
      retryable: false,
      message: 'Onay gerekli.',
    }),
    {
      primaryAction: 'return_to_confirmation',
      canRetry: false,
      canReauthenticate: false,
      canReturnToConfirmation: true,
      canSelectAlternative: true,
    },
  );

  assert.deepEqual(
    getVerificationErrorActionPlan({
      code: 'SERVER_ERROR',
      retryable: true,
      message: 'Geçici hata.',
    }),
    {
      primaryAction: 'retry',
      canRetry: true,
      canReauthenticate: false,
      canReturnToConfirmation: false,
      canSelectAlternative: true,
    },
  );
});

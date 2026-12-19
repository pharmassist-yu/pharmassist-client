import {
  AllergyAssessmentAbortedError,
  AllergyAssessmentError,
  type BoundAllergyAssessmentResult,
  type LimitedAllergyAssessmentRequest,
} from '@/services/allergyAssessment';

export interface AccountContext {
  accountId: string;
  sessionId: number;
}

export type ProductVerificationPhase =
  'idle' | 'pending_confirmation' | 'rejected' | 'assessing' | 'result' | 'error';

export interface ProductVerificationErrorState {
  message: string;
  retryable: boolean;
  code?: string;
}

export interface ProductVerificationState {
  phase: ProductVerificationPhase;
  accountId: string | null;
  sessionId: number | null;
  productId: string | null;
  requestSeq: number;
  result: BoundAllergyAssessmentResult | null;
  error: ProductVerificationErrorState | null;
}

export type ProductVerificationAction =
  | {
      type: 'SELECT_PRODUCT';
      productId: string;
      account: AccountContext | null;
    }
  | {
      type: 'CONFIRM';
    }
  | {
      type: 'RETRY';
    }
  | {
      type: 'REJECT';
    }
  | {
      type: 'CANCEL';
    }
  | {
      type: 'SYNC_ACCOUNT';
      account: AccountContext | null;
    }
  | {
      type: 'ASSESSMENT_SUCCEEDED';
      requestSeq: number;
      accountId: string;
      sessionId: number;
      productId: string;
      result: BoundAllergyAssessmentResult;
    }
  | {
      type: 'ASSESSMENT_FAILED';
      requestSeq: number;
      accountId: string;
      sessionId: number;
      productId: string;
      error: ProductVerificationErrorState;
    };

function normalizeAccount(account: AccountContext | null): AccountContext | null {
  if (!account) {
    return null;
  }
  const normalizedId = account.accountId.trim();
  if (normalizedId.length === 0) {
    return null;
  }
  return {
    accountId: normalizedId,
    sessionId: account.sessionId,
  };
}

export function createInitialProductVerificationState(
  account: AccountContext | null = null,
): ProductVerificationState {
  const normalized = normalizeAccount(account);
  return {
    phase: 'idle',
    accountId: normalized?.accountId ?? null,
    sessionId: normalized?.sessionId ?? null,
    productId: null,
    requestSeq: 0,
    result: null,
    error: null,
  };
}

export function productVerificationReducer(
  state: ProductVerificationState,
  action: ProductVerificationAction,
): ProductVerificationState {
  switch (action.type) {
    case 'SELECT_PRODUCT': {
      const normalizedAccount = normalizeAccount(action.account);
      const normalizedProductId = action.productId.trim();

      if (!normalizedAccount || normalizedProductId.length === 0) {
        return {
          phase: 'idle',
          accountId: normalizedAccount?.accountId ?? null,
          sessionId: normalizedAccount?.sessionId ?? null,
          productId: null,
          requestSeq: state.requestSeq + 1,
          result: null,
          error: null,
        };
      }

      return {
        phase: 'pending_confirmation',
        accountId: normalizedAccount.accountId,
        sessionId: normalizedAccount.sessionId,
        productId: normalizedProductId,
        requestSeq: state.requestSeq + 1,
        result: null,
        error: null,
      };
    }

    case 'CONFIRM': {
      const canConfirm =
        state.phase === 'pending_confirmation' ||
        (state.phase === 'error' && state.error?.retryable === true);
      if (
        !canConfirm ||
        state.accountId === null ||
        state.sessionId === null ||
        state.productId === null
      ) {
        return state;
      }

      return {
        ...state,
        phase: 'assessing',
        requestSeq: state.requestSeq + 1,
        result: null,
        error: null,
      };
    }

    case 'RETRY': {
      if (
        state.phase !== 'error' ||
        state.error?.retryable !== true ||
        state.accountId === null ||
        state.sessionId === null ||
        state.productId === null
      ) {
        return state;
      }

      return {
        ...state,
        phase: 'assessing',
        requestSeq: state.requestSeq + 1,
        result: null,
        error: null,
      };
    }

    case 'REJECT': {
      return {
        ...state,
        phase: state.productId !== null ? 'rejected' : 'idle',
        requestSeq: state.requestSeq + 1,
        result: null,
        error: null,
      };
    }

    case 'CANCEL': {
      return {
        ...state,
        phase: 'idle',
        productId: null,
        requestSeq: state.requestSeq + 1,
        result: null,
        error: null,
      };
    }

    case 'SYNC_ACCOUNT': {
      const normalized = normalizeAccount(action.account);
      const nextAccountId = normalized?.accountId ?? null;
      const nextSessionId = normalized?.sessionId ?? null;

      if (nextAccountId === state.accountId && nextSessionId === state.sessionId) {
        return state;
      }

      return {
        phase: 'idle',
        accountId: nextAccountId,
        sessionId: nextSessionId,
        productId: null,
        requestSeq: state.requestSeq + 1,
        result: null,
        error: null,
      };
    }

    case 'ASSESSMENT_SUCCEEDED': {
      // Stale-response discard invariant: accept only exact active sequence + account + session + product.
      if (
        state.phase !== 'assessing' ||
        action.requestSeq !== state.requestSeq ||
        action.accountId !== state.accountId ||
        action.sessionId !== state.sessionId ||
        action.productId !== state.productId ||
        action.result.accountId !== state.accountId ||
        action.result.productId !== state.productId
      ) {
        return state;
      }

      return {
        ...state,
        phase: 'result',
        result: action.result,
        error: null,
      };
    }

    case 'ASSESSMENT_FAILED': {
      // Stale-response discard invariant: accept only exact active sequence + account + session + product.
      if (
        state.phase !== 'assessing' ||
        action.requestSeq !== state.requestSeq ||
        action.accountId !== state.accountId ||
        action.sessionId !== state.sessionId ||
        action.productId !== state.productId
      ) {
        return state;
      }

      return {
        ...state,
        phase: 'error',
        result: null,
        error: action.error,
      };
    }
  }
}

export function getBoundAssessmentResult(
  state: ProductVerificationState,
  account: AccountContext | null,
  productId: string | null,
): BoundAllergyAssessmentResult | null {
  const normalizedAccount = normalizeAccount(account);
  const normalizedProductId = typeof productId === 'string' ? productId.trim() : '';

  if (
    state.phase !== 'result' ||
    state.result === null ||
    normalizedAccount === null ||
    normalizedProductId.length === 0 ||
    state.accountId !== normalizedAccount.accountId ||
    state.sessionId !== normalizedAccount.sessionId ||
    state.productId !== normalizedProductId ||
    state.result.accountId !== normalizedAccount.accountId ||
    state.result.productId !== normalizedProductId
  ) {
    return null;
  }

  return state.result;
}

export type AssessmentRequester = (
  input: LimitedAllergyAssessmentRequest,
) => Promise<BoundAllergyAssessmentResult>;

export interface ProductVerificationControllerOptions {
  requestAssessment: AssessmentRequester;
  onStateChange?: (state: ProductVerificationState) => void;
  initialAccount?: AccountContext | null;
}

export interface ProductVerificationController {
  getState: () => ProductVerificationState;
  getBoundResult: (
    account: AccountContext | null,
    productId: string | null,
  ) => BoundAllergyAssessmentResult | null;
  selectProduct: (productId: string, account?: AccountContext | null) => void;
  confirm: () => Promise<void>;
  retry: () => Promise<void>;
  reject: () => void;
  cancel: () => void;
  syncAccount: (account: AccountContext | null) => void;
  dispose: () => void;
}

function toWorkflowError(error: unknown): ProductVerificationErrorState {
  if (error instanceof AllergyAssessmentError) {
    return {
      message: error.userMessage,
      retryable: error.retryable,
      code: error.code,
    };
  }

  return {
    message: 'Alerji kontrolü sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.',
    retryable: true,
  };
}

export function createProductVerificationController(
  options: ProductVerificationControllerOptions,
): ProductVerificationController {
  const { requestAssessment, onStateChange, initialAccount = null } = options;
  let state = createInitialProductVerificationState(initialAccount);
  let activeController: AbortController | null = null;

  const abortActiveRequest = () => {
    if (activeController !== null) {
      activeController.abort();
      activeController = null;
    }
  };

  const dispatch = (action: ProductVerificationAction): ProductVerificationState => {
    const nextState = productVerificationReducer(state, action);
    if (nextState !== state) {
      state = nextState;
      onStateChange?.(state);
    }
    return state;
  };

  const runAssessment = async (trigger: 'CONFIRM' | 'RETRY'): Promise<void> => {
    const previousSeq = state.requestSeq;
    const nextState = dispatch({ type: trigger });

    if (
      nextState.phase !== 'assessing' ||
      nextState.requestSeq === previousSeq ||
      nextState.accountId === null ||
      nextState.sessionId === null ||
      nextState.productId === null
    ) {
      return;
    }

    abortActiveRequest();
    const controller = new AbortController();
    activeController = controller;

    const capturedRequestSeq = nextState.requestSeq;
    const capturedAccountId = nextState.accountId;
    const capturedSessionId = nextState.sessionId;
    const capturedProductId = nextState.productId;

    try {
      const result = await requestAssessment({
        productId: capturedProductId,
        accountId: capturedAccountId,
        confirmed: true,
        signal: controller.signal,
      });

      if (controller.signal.aborted) {
        return;
      }

      dispatch({
        type: 'ASSESSMENT_SUCCEEDED',
        requestSeq: capturedRequestSeq,
        accountId: capturedAccountId,
        sessionId: capturedSessionId,
        productId: capturedProductId,
        result,
      });
    } catch (error) {
      if (error instanceof AllergyAssessmentAbortedError || controller.signal.aborted) {
        return;
      }

      dispatch({
        type: 'ASSESSMENT_FAILED',
        requestSeq: capturedRequestSeq,
        accountId: capturedAccountId,
        sessionId: capturedSessionId,
        productId: capturedProductId,
        error: toWorkflowError(error),
      });
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
    }
  };

  return {
    getState: () => state,
    getBoundResult: (account, productId) => getBoundAssessmentResult(state, account, productId),
    selectProduct: (productId, account) => {
      abortActiveRequest();
      const effectiveAccount =
        account !== undefined
          ? account
          : state.accountId !== null && state.sessionId !== null
            ? { accountId: state.accountId, sessionId: state.sessionId }
            : null;
      dispatch({
        type: 'SELECT_PRODUCT',
        productId,
        account: effectiveAccount,
      });
    },
    confirm: () => runAssessment('CONFIRM'),
    retry: () => runAssessment('RETRY'),
    reject: () => {
      abortActiveRequest();
      dispatch({ type: 'REJECT' });
    },
    cancel: () => {
      abortActiveRequest();
      dispatch({ type: 'CANCEL' });
    },
    syncAccount: (account) => {
      const normalized = normalizeAccount(account);
      const nextAccountId = normalized?.accountId ?? null;
      const nextSessionId = normalized?.sessionId ?? null;
      if (nextAccountId !== state.accountId || nextSessionId !== state.sessionId) {
        abortActiveRequest();
      }
      dispatch({ type: 'SYNC_ACCOUNT', account });
    },
    dispose: () => {
      abortActiveRequest();
    },
  };
}

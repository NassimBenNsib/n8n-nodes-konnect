import { describe, expect, it } from 'vitest';
import {
	PRODUCTION_URL,
	SANDBOX_URL,
	buildInitPaymentBody,
	checkKonnectResponse,
	konnectBaseUrl,
	isPaidToWallet,
	lookupFailureAction,
	paymentPath,
	shapePayment,
	toMinorUnits,
	type KonnectCurrency,
} from '../nodes/Konnect/GenericFunctions';

describe('toMinorUnits', () => {
	it.each([
		[10.5, 'TND', 10500],
		[0.1, 'EUR', 10],
		[19.99, 'USD', 1999],
		[1.005, 'EUR', 101],
		[10.5555, 'TND', 10556],
		['10.5', 'TND', 10500],
		[1, 'TND', 1000],
	])('%s %s → %s', (amount, currency, expected) => {
		expect(toMinorUnits(amount as never, currency as KonnectCurrency)).toBe(expected);
	});

	it.each([0, -5, NaN, 'abc', Infinity, ''])('rejects %s', (amount) => {
		expect(() => toMinorUnits(amount as never, 'TND')).toThrow(/amount/i);
	});
});

describe('buildInitPaymentBody', () => {
	const base = {
		receiverWalletId: 'w1',
		amount: 10.5,
		amountIn: 'major' as const,
		currency: 'TND' as const,
		additionalFields: {},
	};

	it('converts major units and always sets token', () => {
		expect(buildInitPaymentBody(base)).toEqual({ receiverWalletId: 'w1', amount: 10500, token: 'TND' });
	});

	it('passes minor units through unchanged', () => {
		expect(buildInitPaymentBody({ ...base, amount: 777, amountIn: 'minor' }).amount).toBe(777);
	});

	it('requires minor units to be a positive integer', () => {
		expect(() => buildInitPaymentBody({ ...base, amount: 7.5, amountIn: 'minor' })).toThrow(/integer/i);
		expect(() => buildInitPaymentBody({ ...base, amount: 0, amountIn: 'minor' })).toThrow(/integer/i);
	});

	it('drops empty optional fields but keeps false booleans', () => {
		expect(
			buildInitPaymentBody({
				...base,
				additionalFields: { description: '', acceptedPaymentMethods: [], orderId: 'o1', checkoutForm: false, email: undefined },
			}),
		).toEqual({ receiverWalletId: 'w1', amount: 10500, token: 'TND', orderId: 'o1', checkoutForm: false });
	});

	it('never sends deprecated fields', () => {
		expect(
			buildInitPaymentBody({ ...base, additionalFields: { successUrl: 'x', failUrl: 'y', silentWebhook: true } }),
		).toEqual({ receiverWalletId: 'w1', amount: 10500, token: 'TND' });
	});

	it('trims and requires the wallet id', () => {
		expect(buildInitPaymentBody({ ...base, receiverWalletId: ' w1 ' }).receiverWalletId).toBe('w1');
		expect(() => buildInitPaymentBody({ ...base, receiverWalletId: ' ' })).toThrow(/wallet/i);
	});
});

describe('shapePayment', () => {
	it('unwraps payment and flags completed as paid', () => {
		expect(shapePayment({ payment: { id: 'p', status: 'completed' } })).toEqual({
			id: 'p',
			status: 'completed',
			paid: true,
		});
	});

	it('treats pending as not paid', () => {
		expect(shapePayment({ payment: { status: 'pending' } }).paid).toBe(false);
	});

	it('throws when the payment object is missing', () => {
		expect(() => shapePayment({})).toThrow(/payment/i);
	});
});

describe('lookupFailureAction', () => {
	it.each([
		[404, 'ignore'],
		[401, 'retry'],
		[429, 'retry'],
		[500, 'retry'],
		[503, 'retry'],
		[undefined, 'retry'],
	])('%s → %s', (status, expected) => {
		expect(lookupFailureAction(status as never)).toBe(expected);
	});
});

describe('konnectBaseUrl', () => {
	it('returns production for production', () => {
		expect(konnectBaseUrl('production')).toBe(PRODUCTION_URL);
	});

	it('defaults to sandbox', () => {
		expect(konnectBaseUrl(undefined)).toBe(SANDBOX_URL);
		expect(konnectBaseUrl('sandbox')).toBe(SANDBOX_URL);
	});
});

describe('paymentPath', () => {
	it('encodes and trims the payment id', () => {
		expect(paymentPath(' a/b?c ')).toBe('/payments/a%2Fb%3Fc');
	});

	it.each(['', '  ', '.', '..'])('rejects %j', (id) => {
		expect(() => paymentPath(id)).toThrow(/payment id/i);
	});
});

describe('isPaidToWallet', () => {
	it.each([
		[{ receiverWallet: 'w1' }, true],
		[{ receiverWallet: { _id: 'w1' } }, true],
		[{ receiverWallet: { id: 'w1' } }, true],
		[{ receiverWallet: { walletId: 'w1' } }, true],
		[{ receiverWallet: { _id: 'other' } }, false],
		[{ receiverWallet: {} }, false],
		[{}, false],
	])('%j → %s', (payment, expected) => {
		expect(isPaidToWallet(payment, ' w1 ')).toBe(expected);
	});

	it('never matches an empty expected wallet', () => {
		expect(isPaidToWallet({ receiverWallet: '' }, '')).toBe(false);
	});
});

describe('checkKonnectResponse (HTTP errors are passed through)', () => {
	it('returns a normal body unchanged', () => {
		expect(checkKonnectResponse({ payUrl: 'u', paymentRef: 'r' })).toEqual({ payUrl: 'u', paymentRef: 'r' });
	});

	it('throws Konnect error messages with their code', () => {
		expect(() =>
			checkKonnectResponse({ errors: [{ code: 'AUTHENTICATE_TOKEN_INVALID', message: 'Error: Invalid Api Key' }] }),
		).toThrow('Konnect: Error: Invalid Api Key (AUTHENTICATE_TOKEN_INVALID)');
	});

	it('rejects a non-object body', () => {
		expect(() => checkKonnectResponse('<html>' as never)).toThrow(/unexpected/i);
	});
});

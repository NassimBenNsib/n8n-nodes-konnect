import { describe, expect, it } from 'vitest';
import {
	PRODUCTION_URL,
	SANDBOX_URL,
	buildInitPaymentBody,
	credentialTestResult,
	konnectBaseUrl,
	lookupFailureAction,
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

describe('credentialTestResult', () => {
	it('treats 404 as an accepted key', () => {
		expect(credentialTestResult(404).status).toBe('OK');
	});

	it('treats 200 as OK', () => {
		expect(credentialTestResult(200).status).toBe('OK');
	});

	it('reports 401 as an invalid key for the environment', () => {
		expect(credentialTestResult(401)).toEqual({
			status: 'Error',
			message: expect.stringMatching(/invalid API key.*environment/i),
		});
	});

	it('reports other codes with the code', () => {
		expect(credentialTestResult(500)).toEqual({ status: 'Error', message: expect.stringMatching(/500/) });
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

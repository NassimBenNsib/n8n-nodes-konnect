import { ApplicationError, type IDataObject, type INodeCredentialTestResult } from 'n8n-workflow';

export const SANDBOX_URL = 'https://api.sandbox.konnect.network/api/v2';
export const PRODUCTION_URL = 'https://api.konnect.network/api/v2';

export type KonnectEnvironment = 'sandbox' | 'production';
export type KonnectCurrency = 'TND' | 'EUR' | 'USD';

/** n8n expression that resolves the API base URL from the credential's environment. */
export const BASE_URL_EXPRESSION = `={{$credentials.environment === "production" ? "${PRODUCTION_URL}" : "${SANDBOX_URL}"}}`;

/** Decimal places of each currency's minor unit (millimes for TND, centimes for EUR/USD). */
const MINOR_UNIT_DECIMALS: Record<KonnectCurrency, number> = { TND: 3, EUR: 2, USD: 2 };

/** Fields Konnect has deprecated; never sent even if present. */
const DEPRECATED_FIELDS = new Set(['silentWebhook', 'successUrl', 'failUrl']);

export function konnectBaseUrl(env: KonnectEnvironment | string | undefined): string {
	return env === 'production' ? PRODUCTION_URL : SANDBOX_URL;
}

/**
 * Converts an amount in major units (e.g. 10.5 TND) to Konnect's integer minor units (10500).
 * Scales in decimal notation so binary floating point cannot shift the result (1.005 EUR → 101).
 */
export function toMinorUnits(amount: number | string, currency: KonnectCurrency): number {
	const value = typeof amount === 'string' && amount.trim() === '' ? NaN : Number(amount);
	if (!Number.isFinite(value) || value <= 0) {
		throw new ApplicationError('Amount must be a positive number');
	}
	const decimals = MINOR_UNIT_DECIMALS[currency];
	if (decimals === undefined) {
		throw new ApplicationError(`Unsupported currency "${currency}"`);
	}
	const minor = Math.round(Number(`${value}e${decimals}`));
	if (!Number.isSafeInteger(minor) || minor <= 0) {
		throw new ApplicationError('Amount is too small or too large to convert');
	}
	return minor;
}

export interface InitPaymentInput {
	receiverWalletId: string;
	amount: number | string;
	amountIn: 'major' | 'minor';
	currency: KonnectCurrency;
	additionalFields: IDataObject;
}

function isEmpty(value: unknown): boolean {
	return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

export function buildInitPaymentBody(input: InitPaymentInput): IDataObject {
	const receiverWalletId = String(input.receiverWalletId ?? '').trim();
	if (!receiverWalletId) {
		throw new ApplicationError('Receiver wallet ID is required');
	}

	let amount: number;
	if (input.amountIn === 'minor') {
		amount = Number(input.amount);
		if (!Number.isSafeInteger(amount) || amount <= 0) {
			throw new ApplicationError('Amount in minor units must be a positive integer');
		}
	} else {
		amount = toMinorUnits(input.amount, input.currency);
	}

	const body: IDataObject = { receiverWalletId, amount, token: input.currency };
	for (const [key, value] of Object.entries(input.additionalFields ?? {})) {
		if (DEPRECATED_FIELDS.has(key) || isEmpty(value)) continue;
		body[key] = value;
	}
	return body;
}

/** Unwraps Konnect's `{ payment }` response and adds a `paid` flag (true only when completed). */
export function shapePayment(response: IDataObject): IDataObject {
	const payment = response?.payment;
	if (!payment || typeof payment !== 'object' || Array.isArray(payment)) {
		throw new ApplicationError('Konnect response did not contain a payment');
	}
	const data = payment as IDataObject;
	return { ...data, paid: data.status === 'completed' };
}

/**
 * What the trigger does when the payment lookup fails: a 404 means an unknown or fake
 * reference (retrying cannot help); anything else may be temporary, so Konnect should retry.
 */
export function lookupFailureAction(statusCode: number | undefined): 'ignore' | 'retry' {
	return statusCode === 404 ? 'ignore' : 'retry';
}

/**
 * Interprets the credential test call (GET a non-existent payment): Konnect answers 404
 * when the key is valid and 401 when it is not.
 */
export function credentialTestResult(statusCode: number): INodeCredentialTestResult {
	if (statusCode === 401) {
		return {
			status: 'Error',
			message: 'Invalid API key for the selected environment (sandbox and production keys differ)',
		};
	}
	if (statusCode === 404 || (statusCode >= 200 && statusCode < 300)) {
		return { status: 'OK', message: 'Connection successful' };
	}
	return { status: 'Error', message: `Konnect returned HTTP ${statusCode}` };
}

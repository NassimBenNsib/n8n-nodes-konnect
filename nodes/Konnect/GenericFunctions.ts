import { ApplicationError, type IDataObject } from 'n8n-workflow';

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

/**
 * Fails with Konnect's own message when the body is an error
 * (`{ errors: [{ code, message }] }`); otherwise returns the body.
 */
export function checkKonnectResponse(response: IDataObject): IDataObject {
	if (!response || typeof response !== 'object' || Array.isArray(response)) {
		throw new ApplicationError('Unexpected response from Konnect');
	}
	const errors = response.errors;
	if (Array.isArray(errors) && errors.length > 0) {
		const first = (errors[0] ?? {}) as IDataObject;
		const message = typeof first.message === 'string' ? first.message : 'Request failed';
		const code = typeof first.code === 'string' ? ` (${first.code})` : '';
		throw new ApplicationError(`Konnect: ${message}${code}`);
	}
	return response;
}

/** Unwraps Konnect's `{ payment }` response and adds a `paid` flag (true only when completed). */
export function shapePayment(response: IDataObject): IDataObject {
	const payment = checkKonnectResponse(response).payment;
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


/** Builds `/payments/{id}`; rejects empty and dot segments that would change the path. */
export function paymentPath(paymentId: unknown): string {
	const id = String(paymentId ?? '').trim();
	if (!id || id === '.' || id === '..') {
		throw new ApplicationError('A valid payment ID is required');
	}
	return `/payments/${encodeURIComponent(id)}`;
}

/** Konnect returns the receiver wallet as an ID or as an object; this reads either. */
function receiverWalletIdOf(payment: IDataObject): string {
	const wallet = payment.receiverWallet;
	if (typeof wallet === 'string') return wallet.trim();
	if (wallet && typeof wallet === 'object' && !Array.isArray(wallet)) {
		const data = wallet as IDataObject;
		const id = data._id ?? data.id ?? data.walletId;
		return typeof id === 'string' ? id.trim() : '';
	}
	return '';
}

/**
 * Whether the payment was made to the given wallet. Konnect's payment lookup is not
 * limited to the key's own wallet, so anyone can point the trigger at a payment to their
 * own wallet; only payments to the user's wallet may start a workflow.
 */
export function isPaidToWallet(payment: IDataObject, walletId: string): boolean {
	const expected = String(walletId ?? '').trim();
	return expected !== '' && receiverWalletIdOf(payment) === expected;
}

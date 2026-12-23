import { NodeApiError, type IWebhookFunctions } from 'n8n-workflow';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KonnectTrigger } from '../nodes/KonnectTrigger/KonnectTrigger.node';
import { SANDBOX_URL } from '../nodes/Konnect/GenericFunctions';

type Setup = { query: Record<string, unknown>; onlyCompleted?: boolean; wallet?: string; lookup: () => Promise<unknown> };

let res: { status: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> };
let request: ReturnType<typeof vi.fn>;

function run({ query, onlyCompleted = false, wallet = 'w1', lookup }: Setup) {
	request = vi.fn(lookup);
	const ctx = {
		getRequestObject: () => ({ query }),
		getResponseObject: () => res,
		getNodeParameter: (name: string) =>
			name === 'options' ? { onlyCompleted } : name === 'receiverWalletId' ? wallet : undefined,
		getCredentials: async () => ({ environment: 'sandbox', apiKey: 'k' }),
		getNode: () => ({ name: 'Konnect Trigger', type: 'n8n-nodes-konnect.konnectTrigger', typeVersion: 1, position: [0, 0], parameters: {} }),
		helpers: {
			httpRequestWithAuthentication: request,
			returnJsonArray: (data: object | object[]) => (Array.isArray(data) ? data : [data]).map((json) => ({ json })),
		},
	} as unknown as IWebhookFunctions;
	return new KonnectTrigger().webhook.call(ctx);
}

const completed = async () => ({ payment: { id: 'r1', status: 'completed', receiverWallet: { _id: 'w1' } } });
const pending = async () => ({ payment: { id: 'r1', status: 'pending', receiverWallet: { _id: 'w1' } } });
const otherWallet = async () => ({ payment: { id: 'r1', status: 'completed', receiverWallet: { _id: 'attacker' } } });
const failWith = (httpCode?: number) => async () => {
	throw httpCode === undefined ? new Error('socket hang up') : Object.assign(new Error('fail'), { httpCode: String(httpCode) });
};

function expectSkipped(result: Awaited<ReturnType<typeof run>>) {
	expect(res.status).toHaveBeenCalledWith(200);
	expect(res.end).toHaveBeenCalled();
	expect(result.noWebhookResponse).toBe(true);
	expect(result.workflowData).toBeUndefined();
}

beforeEach(() => {
	res = { status: vi.fn(), end: vi.fn() };
	res.status.mockReturnValue(res);
});

describe('KonnectTrigger.webhook', () => {
	it('answers 200 without an execution or API call when payment_ref is missing', async () => {
		expectSkipped(await run({ query: {}, lookup: completed }));
		expect(request).not.toHaveBeenCalled();
	});

	it('emits the re-fetched payment with paid: true when completed', async () => {
		const result = await run({ query: { payment_ref: 'r1' }, lookup: completed });
		expect(result.workflowData?.[0]?.[0]?.json).toEqual({ id: 'r1', status: 'completed', receiverWallet: { _id: 'w1' }, paid: true });
	});

	it('looks the payment up with the konnectApi credential and an encoded reference', async () => {
		await run({ query: { payment_ref: 'a/b?c' }, lookup: completed });
		expect(request).toHaveBeenCalledWith(
			'konnectApi',
			expect.objectContaining({ method: 'GET', url: `${SANDBOX_URL}/payments/a%2Fb%3Fc` }),
		);
	});

	it('uses the first value when payment_ref is repeated', async () => {
		await run({ query: { payment_ref: ['r1', 'r2'] }, lookup: completed });
		expect(request).toHaveBeenCalledWith('konnectApi', expect.objectContaining({ url: `${SANDBOX_URL}/payments/r1` }));
	});

	it('answers 200 without an execution when the payment is unknown (404)', async () => {
		expectSkipped(await run({ query: { payment_ref: 'nope' }, lookup: failWith(404) }));
	});

	it.each([401, 429, 500, undefined])(
		'throws NodeApiError on lookup failure %s so n8n answers 500 and Konnect retries',
		async (code) => {
			await expect(run({ query: { payment_ref: 'r1' }, lookup: failWith(code) })).rejects.toBeInstanceOf(NodeApiError);
		},
	);

	it('skips pending payments when Only Completed Payments is on', async () => {
		expectSkipped(await run({ query: { payment_ref: 'r1' }, onlyCompleted: true, lookup: pending }));
	});

	it('emits pending payments with paid: false when the option is off', async () => {
		const result = await run({ query: { payment_ref: 'r1' }, lookup: pending });
		expect(result.workflowData?.[0]?.[0]?.json.paid).toBe(false);
	});

	it('ignores a completed payment made to another wallet', async () => {
		expectSkipped(await run({ query: { payment_ref: 'r1' }, lookup: otherWallet }));
	});

	it.each(['.', '..'])('treats payment_ref %j as missing', async (ref) => {
		expectSkipped(await run({ query: { payment_ref: ref }, lookup: completed }));
		expect(request).not.toHaveBeenCalled();
	});
});

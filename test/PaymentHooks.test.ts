import { NodeOperationError, type IExecuteSingleFunctions, type IHttpRequestOptions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { checkResponsePostReceive, getPaymentPreSend, initPaymentPreSend, shapePaymentPostReceive } from '../nodes/Konnect/resources/payment/hooks';

function ctx(params: Record<string, unknown>): IExecuteSingleFunctions {
	return {
		getNodeParameter: (name: string, fallback?: unknown) => (name in params ? params[name] : fallback),
		getNode: () => ({ name: 'Konnect', type: 'n8n-nodes-konnect.konnect', typeVersion: 1, position: [0, 0], parameters: {} }),
	} as unknown as IExecuteSingleFunctions;
}

describe('initPaymentPreSend', () => {
	it('builds the init-payment body from the node parameters', async () => {
		const options = await initPaymentPreSend.call(
			ctx({
				receiverWalletId: 'w1',
				amount: 10.5,
				amountIn: 'major',
				currency: 'TND',
				additionalFields: { orderId: 'o1', description: '' },
			}),
			{ url: '/payments/init-payment', method: 'POST' } as IHttpRequestOptions,
		);
		expect(options.body).toEqual({ receiverWalletId: 'w1', amount: 10500, token: 'TND', orderId: 'o1' });
		expect(options.url).toBe('/payments/init-payment');
	});

	it('reports invalid input as a NodeOperationError', async () => {
		await expect(
			initPaymentPreSend.call(
				ctx({ receiverWalletId: 'w1', amount: -1, amountIn: 'major', currency: 'TND', additionalFields: {} }),
				{} as IHttpRequestOptions,
			),
		).rejects.toBeInstanceOf(NodeOperationError);
	});
});

describe('shapePaymentPostReceive', () => {
	it('unwraps each payment and adds paid', async () => {
		const items = await shapePaymentPostReceive.call(
			ctx({}),
			[{ json: { payment: { id: 'p1', status: 'completed' } } }],
			{ body: {}, headers: {}, statusCode: 200 },
		);
		expect(items).toEqual([{ json: { id: 'p1', status: 'completed', paid: true } }]);
	});
});

describe('getPaymentPreSend', () => {
	it('sets the encoded payment path', async () => {
		const options = await getPaymentPreSend.call(ctx({ paymentId: ' r1 ' }), { url: '/payments' } as IHttpRequestOptions);
		expect(options.url).toBe('/payments/r1');
	});

	it('rejects a dot path as a NodeOperationError', async () => {
		await expect(
			getPaymentPreSend.call(ctx({ paymentId: '..' }), { url: '/payments' } as IHttpRequestOptions),
		).rejects.toBeInstanceOf(NodeOperationError);
	});
});

describe('routing passes HTTP errors to the hooks', () => {
	it('both operations ignore HTTP status errors and check the body', async () => {
		const { paymentDescription } = await import('../nodes/Konnect/resources/payment');
		const operation = paymentDescription.find((p) => p.name === 'operation');
		const options = (operation?.options ?? []) as Array<{
			value: string;
			routing?: { request?: { ignoreHttpStatusErrors?: boolean }; output?: { postReceive?: unknown[] } };
		}>;
		expect(options.map((o) => [o.value, o.routing?.request?.ignoreHttpStatusErrors, o.routing?.output?.postReceive?.length])).toEqual([
			['create', true, 1],
			['get', true, 1],
		]);
	});

	it('shows Konnect errors from Create', async () => {
		await expect(
			checkResponsePostReceive.call(ctx({}), [{ json: { errors: [{ code: 'X', message: 'bad wallet' }] } }], {
				body: {},
				headers: {},
				statusCode: 422,
			}),
		).rejects.toThrow(/bad wallet \(X\)/);
	});

	it('shows "Paiement non trouvé" from Get', async () => {
		await expect(
			shapePaymentPostReceive.call(ctx({}), [{ json: { errors: [{ code: 'NOT_FOUND', message: 'Paiement non trouvé' }] } }], {
				body: {},
				headers: {},
				statusCode: 404,
			}),
		).rejects.toThrow(/Paiement non trouvé/);
	});
});

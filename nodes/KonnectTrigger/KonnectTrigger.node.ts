import {
	NodeApiError,
	NodeConnectionTypes,
	type IDataObject,
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
	type JsonObject,
} from 'n8n-workflow';
import {
	isPaidToWallet,
	konnectBaseUrl,
	lookupFailureAction,
	paymentPath,
	shapePayment,
} from '../Konnect/GenericFunctions';

function firstValue(value: unknown): string {
	const first = Array.isArray(value) ? value[0] : value;
	return typeof first === 'string' ? first.trim() : '';
}

function statusOf(error: { httpCode?: unknown; statusCode?: unknown; response?: { status?: unknown } }): number | undefined {
	const status = Number(error?.httpCode ?? error?.response?.status ?? error?.statusCode);
	return Number.isFinite(status) ? status : undefined;
}

export class KonnectTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Konnect Trigger',
		name: 'konnectTrigger',
		icon: { light: 'file:konnect.svg', dark: 'file:konnect.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: 'Payment status changes',
		description: 'Starts the workflow when Konnect reports a payment status change (unofficial)',
		defaults: {
			name: 'Konnect Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'konnectApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'GET',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName:
					"Konnect has no API to register webhooks. Copy this node's Production URL into the Konnect node's Create → Webhook URL field. Each notification is re-checked with the Konnect API before the workflow starts.",
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Receiver Wallet ID',
				name: 'receiverWalletId',
				type: 'string',
				required: true,
				default: '',
				description:
					'Your Konnect wallet ID. Only payments made to this wallet start the workflow, so nobody can trigger it with a payment to their own wallet.',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Only Completed Payments',
						name: 'onlyCompleted',
						type: 'boolean',
						default: false,
						description: 'Whether to start the workflow only when the payment status is completed',
					},
				],
			},
		],
	};

	// Konnect takes the webhook URL per payment (Create → Webhook URL), so there is
	// nothing to register, check or remove on Konnect's side.
	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async create(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const res = this.getResponseObject();
		const skip = (): IWebhookResponseData => {
			res.status(200).end();
			return { noWebhookResponse: true };
		};

		let path: string;
		try {
			path = paymentPath(firstValue(req.query?.payment_ref));
		} catch {
			return skip();
		}

		const credentials = await this.getCredentials('konnectApi');
		let response: IDataObject;
		try {
			response = (await this.helpers.httpRequestWithAuthentication.call(this, 'konnectApi', {
				method: 'GET',
				url: `${konnectBaseUrl(credentials.environment as string)}${path}`,
				json: true,
			})) as IDataObject;
		} catch (error) {
			if (lookupFailureAction(statusOf(error)) === 'ignore') return skip();
			// Thrown so n8n answers 500 and Konnect can retry; the error is logged by n8n.
			throw new NodeApiError(this.getNode(), error as JsonObject);
		}

		const payment = shapePayment(response);
		const receiverWalletId = this.getNodeParameter('receiverWalletId', '') as string;
		if (!isPaidToWallet(payment, receiverWalletId)) return skip();
		const { onlyCompleted = false } = this.getNodeParameter('options', {}) as { onlyCompleted?: boolean };
		if (onlyCompleted && payment.paid !== true) return skip();

		return { workflowData: [this.helpers.returnJsonArray([payment])] };
	}
}

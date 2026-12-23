import type { INodeProperties } from 'n8n-workflow';

const showOnlyForPaymentGet = {
	operation: ['get'],
	resource: ['payment'],
};

export const paymentGetDescription: INodeProperties[] = [
	{
		displayName: 'Payment ID',
		name: 'paymentId',
		type: 'string',
		required: true,
		displayOptions: { show: showOnlyForPaymentGet },
		default: '',
		description: 'The paymentRef returned by Create, or payment_ref from the Konnect Trigger',
	},
];

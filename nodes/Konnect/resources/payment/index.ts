import type { INodeProperties } from 'n8n-workflow';
import { paymentCreateDescription } from './create';
import { paymentGetDescription } from './get';
import {
	checkResponsePostReceive,
	getPaymentPreSend,
	initPaymentPreSend,
	shapePaymentPostReceive,
} from './hooks';

const showOnlyForPayments = {
	resource: ['payment'],
};

// HTTP errors are passed to the postReceive hooks so Konnect's own message and
// code reach the user (n8n's generic HTTP error would hide them).
export const paymentDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: showOnlyForPayments },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create a payment',
				description: 'Create a payment and get a link the payer can use',
				routing: {
					request: {
						method: 'POST',
						url: '/payments/init-payment',
						ignoreHttpStatusErrors: true,
					},
					send: {
						preSend: [initPaymentPreSend],
					},
					output: {
						postReceive: [checkResponsePostReceive],
					},
				},
			},
			{
				name: 'Get',
				value: 'get',
				action: 'Get a payment',
				description: 'Get the status and details of a payment',
				routing: {
					request: {
						method: 'GET',
						url: '/payments',
						ignoreHttpStatusErrors: true,
					},
					send: {
						preSend: [getPaymentPreSend],
					},
					output: {
						postReceive: [shapePaymentPostReceive],
					},
				},
			},
		],
		default: 'create',
	},
	...paymentCreateDescription,
	...paymentGetDescription,
];

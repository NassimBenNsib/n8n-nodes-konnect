import type { INodeProperties } from 'n8n-workflow';
import { paymentCreateDescription } from './create';
import { paymentGetDescription } from './get';
import { getPaymentPreSend, initPaymentPreSend, shapePaymentPostReceive } from './hooks';

const showOnlyForPayments = {
	resource: ['payment'],
};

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
					},
					send: {
						preSend: [initPaymentPreSend],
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

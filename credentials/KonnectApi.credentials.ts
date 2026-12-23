import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';
import { BASE_URL_EXPRESSION } from '../nodes/Konnect/GenericFunctions';

export class KonnectApi implements ICredentialType {
	name = 'konnectApi';

	displayName = 'Konnect API';

	icon: Icon = { light: 'file:../nodes/Konnect/konnect.svg', dark: 'file:../nodes/Konnect/konnect.dark.svg' };

	documentationUrl = 'https://github.com/NassimBenNsib/n8n-nodes-konnect?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description: 'API key from your Konnect dashboard. Sandbox and production keys are different.',
		},
		{
			displayName: 'Environment',
			name: 'environment',
			type: 'options',
			options: [
				{ name: 'Sandbox', value: 'sandbox' },
				{ name: 'Production', value: 'production' },
			],
			default: 'sandbox',
			description: 'Which Konnect environment the API key belongs to',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'x-api-key': '={{$credentials.apiKey}}',
			},
		},
	};

	// Konnect has no "who am I" endpoint, and payment lookups do not check the key.
	// An empty init-payment request is rejected with 401 for a bad key, and with a
	// validation error (never a created payment) for a valid one.
	test: ICredentialTestRequest = {
		request: {
			baseURL: BASE_URL_EXPRESSION,
			url: '/payments/init-payment',
			method: 'POST',
			body: {},
			ignoreHttpStatusErrors: true,
		},
		rules: [
			{
				type: 'responseCode',
				properties: {
					value: 401,
					message: 'Invalid API key for the selected environment (sandbox and production keys differ)',
				},
			},
		],
	};
}

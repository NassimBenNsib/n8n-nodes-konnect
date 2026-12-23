import { describe, expect, it } from 'vitest';
import { KonnectApi } from '../credentials/KonnectApi.credentials';

describe('KonnectApi credential test', () => {
	const test = new KonnectApi().test;

	// n8n only evaluates responseCode rules when the request throws; with
	// ignoreHttpStatusErrors the 401 comes back as a normal response, so the
	// bad key must be detected from the response body instead.
	it('detects a rejected key from the response body', () => {
		expect(test.request.ignoreHttpStatusErrors).toBe(true);
		expect(test.rules).toEqual([
			{
				type: 'responseSuccessBody',
				properties: {
					key: 'errors[0].code',
					value: 'AUTHENTICATE_TOKEN_INVALID',
					message: expect.stringMatching(/invalid API key.*environment/i),
				},
			},
		]);
	});
});

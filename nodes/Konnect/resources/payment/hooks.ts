import {
	NodeOperationError,
	type IDataObject,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeExecutionData,
} from 'n8n-workflow';
import {
	buildInitPaymentBody,
	checkKonnectResponse,
	paymentPath,
	shapePayment,
	type KonnectCurrency,
} from '../../GenericFunctions';

/** Builds the whole init-payment body, converting the amount to Konnect's minor units. */
export async function initPaymentPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	try {
		requestOptions.body = buildInitPaymentBody({
			receiverWalletId: this.getNodeParameter('receiverWalletId') as string,
			amount: this.getNodeParameter('amount') as number,
			amountIn: this.getNodeParameter('amountIn', 'major') as 'major' | 'minor',
			currency: this.getNodeParameter('currency', 'TND') as KonnectCurrency,
			additionalFields: this.getNodeParameter('additionalFields', {}) as IDataObject,
		});
	} catch (error) {
		throw new NodeOperationError(this.getNode(), error as Error);
	}
	return requestOptions;
}

/** Unwraps `{ payment }` and adds the `paid` flag. */
export async function shapePaymentPostReceive(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
): Promise<INodeExecutionData[]> {
	try {
		return items.map((item) => ({ ...item, json: shapePayment(item.json) }));
	} catch (error) {
		throw new NodeOperationError(this.getNode(), error as Error);
	}
}

/** Sets the Get URL from the Payment ID (trimmed, encoded, no dot segments). */
export async function getPaymentPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	try {
		requestOptions.url = paymentPath(this.getNodeParameter('paymentId'));
	} catch (error) {
		throw new NodeOperationError(this.getNode(), error as Error);
	}
	return requestOptions;
}

/** Passes the body through, or fails with Konnect's own error message. */
export async function checkResponsePostReceive(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
): Promise<INodeExecutionData[]> {
	try {
		return items.map((item) => ({ ...item, json: checkKonnectResponse(item.json) }));
	} catch (error) {
		throw new NodeOperationError(this.getNode(), error as Error);
	}
}
